"""Helpers for skill descriptions, which are stored as HTML from the rich text editor."""
import re
from html import escape

import nh3

_TAGS = re.compile(r'<(?!img\b)[^>]*>', re.IGNORECASE)


def plain_text_to_html(text):
    """Turn a plain text description into HTML: escape it, one paragraph per line, blank lines dropped."""
    lines = [line for line in (text or '').replace('\r\n', '\n').replace('\r', '\n').split('\n') if line.strip()]
    return ''.join(f'<p>{escape(line, quote=False)}</p>' for line in lines)


def is_empty_html(html):
    """True for '', whitespace and editor placeholders such as '<p></p>' or '<p><br></p>'."""
    return not _TAGS.sub('', (html or '').replace('&nbsp;', ' ')).strip() and '<img' not in (html or '').lower()


ALLOWED_TAGS = {'p', 'br', 'strong', 'em', 'u', 'ul', 'ol', 'li', 'h2', 'h3', 'a', 'table', 'tbody', 'thead', 'tr', 'th', 'td'}
ALLOWED_ATTRIBUTES = {'a': {'href'}, 'th': {'colspan', 'rowspan'}, 'td': {'colspan', 'rowspan'}}
ALLOWED_URL_SCHEMES = {'http', 'https', 'mailto'}


def clean_html(html):
    """Keep only the formatting the editor offers; scripts, event handlers, images and other link types are removed.

    Returns '' when nothing is left. Links open with rel="noopener noreferrer".
    """
    cleaned = nh3.clean(html or '', tags=ALLOWED_TAGS, attributes=ALLOWED_ATTRIBUTES, url_schemes=ALLOWED_URL_SCHEMES)
    return '' if is_empty_html(cleaned) else cleaned
