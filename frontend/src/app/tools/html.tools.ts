/** Helpers for descriptions that are stored as HTML by the rich text editor. */
export class HtmlTools {
  /** Editors add a wrapping paragraph, so '<p></p>' and similar mean 'nothing typed': store that as ''. */
  public static normalize(html: string | undefined | null): string {
    return !html || (HtmlTools.toText(html) === '' && !/<img\b/i.test(html)) ? '' : html;
  }

  /** The text of some HTML without tags, for previews: blocks and line breaks become spaces. */
  public static toText(html: string | undefined | null): string {
    if (!html) {
      return '';
    }
    const spaced = html.replace(/<\/(p|div|li|h[1-6]|blockquote|pre)>|<br\s*\/?>/gi, ' ');
    const doc = new DOMParser().parseFromString(spaced, 'text/html');
    return (doc.body.textContent ?? '').replace(/\s+/g, ' ').trim();
  }
}
