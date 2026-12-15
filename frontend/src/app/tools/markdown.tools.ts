export class MarkdownTools {
  public static toHtml(input: string | undefined | null): string {
    if (!input) {
      return '';
    }
    const sanitized = input.replaceAll('\0', '');
    const escaped = MarkdownTools.escapeHtml(sanitized);
    const blocks = MarkdownTools.parseBlocks(escaped);
    return '<div class="md">' + blocks + '</div>';
  }

  private static escapeHtml(text: string): string {
    return text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;');
  }

  private static parseBlocks(text: string): string {
    const lines = text.split('\n');
    const result: string[] = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];

      // Fenced code block
      if (line.trimEnd() === '```' || line.startsWith('```')) {
        i++;
        const codeLines: string[] = [];
        while (i < lines.length && !lines[i].trimEnd().startsWith('```')) {
          codeLines.push(lines[i]);
          i++;
        }
        if (i < lines.length) {
          i++;
        }
        result.push('<pre class="md-pre"><code class="md-code-block">' + codeLines.join('\n') + '</code></pre>');
        continue;
      }

      // Unordered list
      if (/^[*-] /.test(line)) {
        const items: string[] = [];
        while (i < lines.length && /^[*-] /.test(lines[i])) {
          items.push(MarkdownTools.parseInline(lines[i].replace(/^[*-] /, '')));
          i++;
        }
        result.push('<ul class="md-ul">' + items.map(item => '<li class="md-li">' + item + '</li>').join('') + '</ul>');
        continue;
      }

      // Ordered list
      if (/^\d+\. /.test(line)) {
        const items: string[] = [];
        while (i < lines.length && /^\d+\. /.test(lines[i])) {
          items.push(MarkdownTools.parseInline(lines[i].replace(/^\d+\. /, '')));
          i++;
        }
        result.push('<ol class="md-ol">' + items.map(item => '<li class="md-li">' + item + '</li>').join('') + '</ol>');
        continue;
      }

      // Blank line
      if (line.trim() === '') {
        i++;
        continue;
      }

      // Paragraph
      const paraLines: string[] = [];
      while (
        i < lines.length &&
        lines[i].trim() !== '' &&
        !/^[*-] /.test(lines[i]) &&
        !/^\d+\. /.test(lines[i]) &&
        !lines[i].trimEnd().startsWith('```')
      ) {
        paraLines.push(lines[i]);
        i++;
      }
      result.push('<p class="md-p">' + MarkdownTools.parseInline(paraLines.join('<br>')) + '</p>');
    }

    return result.join('');
  }

  private static parseInline(text: string): string {
    // Extract inline code spans to protect from further processing
    const codePlaceholders: string[] = [];
    text = text.replace(/`([^`]+)`/g, (_match, code) => {
      const index = codePlaceholders.length;
      codePlaceholders.push('<code class="md-code">' + code + '</code>');
      return '\x00CODE' + index + '\x00';
    });

    // Bold (**text**)
    text = text.replace(/\*\*(.+?)\*\*/g, '<strong class="md-bold">$1</strong>');

    // Italic (*text*)
    text = text.replace(/\*(.+?)\*/g, '<em class="md-italic">$1</em>');

    // Restore code placeholders
    // The placeholders are wrapped in NUL characters on purpose: user text never contains them (stripped above).
    // eslint-disable-next-line no-control-regex
    text = text.replace(/\x00CODE(\d+)\x00/g, (_match, index) => {
      return codePlaceholders[parseInt(index, 10)];
    });

    return text;
  }
}
