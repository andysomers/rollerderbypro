"""Helpers for skill descriptions, which are stored as HTML from the rich text editor."""
import re
from html import escape

_TAGS = re.compile(r'<(?!img\b)[^>]*>', re.IGNORECASE)


def plain_text_to_html(text):
    """Turn a plain text description into HTML: escape it, one paragraph per line, blank lines dropped."""
    lines = [line for line in (text or '').replace('\r\n', '\n').replace('\r', '\n').split('\n') if line.strip()]
    return ''.join(f'<p>{escape(line, quote=False)}</p>' for line in lines)


def is_empty_html(html):
    """True for '', whitespace and editor placeholders such as '<p></p>' or '<p><br></p>'."""
    return not _TAGS.sub('', (html or '').replace('&nbsp;', ' ')).strip() and '<img' not in (html or '').lower()
