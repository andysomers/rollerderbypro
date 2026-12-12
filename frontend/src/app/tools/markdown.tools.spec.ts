import {MarkdownTools} from './markdown.tools';

describe('MarkdownTools.toHtml', () => {
  const wrap = (inner: string) => '<div class="md">' + inner + '</div>';

  it('returns an empty string for empty, null and undefined input', () => {
    expect(MarkdownTools.toHtml('')).toBe('');
    expect(MarkdownTools.toHtml(null)).toBe('');
    expect(MarkdownTools.toHtml(undefined)).toBe('');
  });

  describe('security', () => {
    it('renders script tags as text', () => {
      const html = MarkdownTools.toHtml('<script>alert(1)</script>');
      expect(html).not.toContain('<script');
      expect(html).toBe(wrap('<p class="md-p">&lt;script&gt;alert(1)&lt;/script&gt;</p>'));
    });

    it('escapes & < > " and \' in a paragraph', () => {
      expect(MarkdownTools.toHtml(`a & b < c > d "e" 'f'`))
        .toBe(wrap('<p class="md-p">a &amp; b &lt; c &gt; d &quot;e&quot; &#39;f&#39;</p>'));
    });

    it('escapes ampersands first so entities are not double decoded', () => {
      expect(MarkdownTools.toHtml('&lt;')).toBe(wrap('<p class="md-p">&amp;lt;</p>'));
    });

    it('cannot break out of an attribute-like context with quotes', () => {
      const html = MarkdownTools.toHtml('" onmouseover="alert(1)');
      expect(html).not.toContain('" onmouseover');
      expect(html).toContain('&quot; onmouseover=&quot;alert(1)');
    });

    it('escapes HTML inside bold, italic, lists and code', () => {
      expect(MarkdownTools.toHtml('**<img src=x onerror=1>**'))
        .toBe(wrap('<p class="md-p"><strong class="md-bold">&lt;img src=x onerror=1&gt;</strong></p>'));
      expect(MarkdownTools.toHtml('- <b>x</b>'))
        .toBe(wrap('<ul class="md-ul"><li class="md-li">&lt;b&gt;x&lt;/b&gt;</li></ul>'));
      expect(MarkdownTools.toHtml('`<i>`'))
        .toBe(wrap('<p class="md-p"><code class="md-code">&lt;i&gt;</code></p>'));
      expect(MarkdownTools.toHtml('```\n<script>\n```'))
        .toBe(wrap('<pre class="md-pre"><code class="md-code-block">&lt;script&gt;</code></pre>'));
    });

    it('strips NUL characters so they cannot fake the inline-code placeholder', () => {
      const html = MarkdownTools.toHtml('a\x00b');
      expect(html).toBe(wrap('<p class="md-p">ab</p>'));
      expect(MarkdownTools.toHtml('`x` \x00CODE0\x00'))
        .toBe(wrap('<p class="md-p"><code class="md-code">x</code> CODE0</p>'));
    });
  });

  describe('blocks', () => {
    it('renders a paragraph', () => {
      expect(MarkdownTools.toHtml('Hello')).toBe(wrap('<p class="md-p">Hello</p>'));
    });

    it('joins consecutive lines with <br> and splits paragraphs on blank lines', () => {
      expect(MarkdownTools.toHtml('one\ntwo\n\nthree'))
        .toBe(wrap('<p class="md-p">one<br>two</p><p class="md-p">three</p>'));
    });

    it('renders unordered lists with - or *', () => {
      expect(MarkdownTools.toHtml('- a\n* b'))
        .toBe(wrap('<ul class="md-ul"><li class="md-li">a</li><li class="md-li">b</li></ul>'));
    });

    it('renders ordered lists', () => {
      expect(MarkdownTools.toHtml('1. a\n2. b'))
        .toBe(wrap('<ol class="md-ol"><li class="md-li">a</li><li class="md-li">b</li></ol>'));
    });

    it('ends a paragraph where a list starts', () => {
      expect(MarkdownTools.toHtml('intro\n- a'))
        .toBe(wrap('<p class="md-p">intro</p><ul class="md-ul"><li class="md-li">a</li></ul>'));
    });

    it('renders fenced code verbatim, without inline formatting', () => {
      expect(MarkdownTools.toHtml('```\nline **1**\nline 2\n```'))
        .toBe(wrap('<pre class="md-pre"><code class="md-code-block">line **1**\nline 2</code></pre>'));
    });

    it('treats an unclosed fence as code until the end', () => {
      expect(MarkdownTools.toHtml('```\nabc'))
        .toBe(wrap('<pre class="md-pre"><code class="md-code-block">abc</code></pre>'));
    });
  });

  describe('inline', () => {
    it('renders bold, italic and code', () => {
      expect(MarkdownTools.toHtml('**b** and *i* and `c`')).toBe(wrap(
        '<p class="md-p"><strong class="md-bold">b</strong> and <em class="md-italic">i</em> and <code class="md-code">c</code></p>'));
    });

    it('does not format inside inline code', () => {
      expect(MarkdownTools.toHtml('`**x** *y*`'))
        .toBe(wrap('<p class="md-p"><code class="md-code">**x** *y*</code></p>'));
    });

    it('leaves unmatched markers as text', () => {
      expect(MarkdownTools.toHtml('2 * 3')).toBe(wrap('<p class="md-p">2 * 3</p>'));
      expect(MarkdownTools.toHtml('**open')).toBe(wrap('<p class="md-p">**open</p>'));
    });
  });
});
