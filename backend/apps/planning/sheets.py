"""
Reading public Google Sheets for the planning import.

Only the `docs.google.com` gviz CSV endpoint is used (the xlsx export redirects to a host cloud containers can't reach). The sheet
must be public; a private, missing or unrecognised sheet gives a `SheetProblem` with a message that says what to check ("needs manual
review"). Columns are found by header text (trimmed, case-insensitive), never by position. No AI is involved anywhere.
"""
import csv
import io
import re
import urllib.error
import urllib.parse
import urllib.request

from .positions import KIND

TIMEOUT = 30
SHEET_ID = re.compile(r'docs\.google\.com/spreadsheets/d/([A-Za-z0-9_-]{20,})')
TAB = re.compile(r'items\.push\(\{name: "(.*?)",.*?gid: "(\d+)"', re.S)


class SheetProblem(Exception):
    """The sheet can't be imported as it is; the message tells the organiser what to check."""


def sheet_id_from_url(url):
    match = SHEET_ID.search(url or '')
    if not match:
        raise SheetProblem('This is not a link to a Google Sheet (https://docs.google.com/spreadsheets/d/...).')
    return match.group(1)


def _get(url):
    try:
        with urllib.request.urlopen(url, timeout=TIMEOUT) as response:  # noqa: S310 (host is fixed, only the sheet id varies)
            return response.read().decode('utf-8')
    except urllib.error.HTTPError as error:
        if error.code in (401, 403, 404):
            raise SheetProblem('The sheet is private or does not exist. Share it with "anyone with the link" and try again.') from error
        raise SheetProblem(f'Google answered with an error ({error.code}). Try again later.') from error
    except (urllib.error.URLError, TimeoutError, OSError) as error:
        raise SheetProblem('The sheet could not be reached. Try again later.') from error


def fetch_tabs(sheet_id):
    """The tabs of a sheet as [(name, gid)]."""
    html = _get(f'https://docs.google.com/spreadsheets/d/{sheet_id}/htmlview')
    tabs = [(name.replace('\\/', '/'), gid) for name, gid in TAB.findall(html)]
    if not tabs:
        raise SheetProblem('No tabs found: is the sheet public?')
    return tabs


def fetch_rows(sheet_id, gid):
    """One tab as a list of rows (lists of strings)."""
    text = _get(f'https://docs.google.com/spreadsheets/d/{sheet_id}/gviz/tq?tqx=out:csv&gid={urllib.parse.quote(str(gid))}')
    return list(csv.reader(io.StringIO(text)))


def normalise(text):
    return ' '.join((text or '').replace('\xa0', ' ').split()).lower()


def pick_tab(tabs, wanted=None, *, words):
    """The tab asked for by name, or the single tab whose name contains all `words`."""
    if wanted:
        for name, gid in tabs:
            if normalise(name) == normalise(wanted):
                return name, gid
        raise SheetProblem(f'There is no tab called "{wanted}".')
    found = [(name, gid) for name, gid in tabs if all(word in normalise(name) for word in words)]
    if len(found) != 1:
        names = ', '.join(name for name, _ in tabs)
        raise SheetProblem(f'Could not tell which tab to use (tabs: {names}). Fill in the tab name.')
    return found[0]


# --- officials responses ---------------------------------------------------------------------------------------------------------

# Each field is found by the first header that satisfies the rule (a function of the normalised header).
OFFICIAL_COLUMNS = {
    'derby_name': lambda h: h == 'derby name',
    'league': lambda h: h.startswith('league affiliation') or h == 'league',
    'email': lambda h: h.startswith('email') or h.startswith('e-mail'),
    'cv': lambda h: 'cv' in h.split() or h.startswith('officials cv') or 'cv (' in h,
    'apply_as': lambda h: h.startswith('i would like to apply as'),
    'so_positions': lambda h: 'skating official' in h and 'non-skating' not in h and 'position' in h,
    'nso_positions': lambda h: 'non-skating official' in h and 'position' in h,
    'pronouns': lambda h: h.startswith('pronoun'),
    'remarks': lambda h: h.startswith('anything you would like to add') or h in ('remarks', 'comments'),
}
REQUIRED_OFFICIAL_COLUMNS = ['derby_name']

# Position names as written in the form, and as codes.
POSITION_WORDS = {
    'hr': 'HR', 'head referee': 'HR', 'ipr': 'IPR', 'inside pack referee': 'IPR', 'jr': 'JR', 'jammer referee': 'JR',
    'opr': 'OPR', 'outside pack referee': 'OPR', 'alt': 'ALT', 'alternate': 'ALT', 'ref alternate': 'ALT',
    'head nso': 'HNSO', 'hnso': 'HNSO', 'head non skating official': 'HNSO', 'penalty wrangler': 'PW', 'pw': 'PW',
    'jam timer': 'JT', 'jt': 'JT', 'penalty lineup tracker': 'PLT', 'penalty lineup tracker (on paper)': 'PLT',
    'penalty line-up tracker': 'PLT', 'plt': 'PLT', 'scoreboard operator': 'SBO', 'sbo': 'SBO', 'scorekeeper': 'SK', 'sk': 'SK',
    'penalty box manager': 'PBM', 'pbm': 'PBM', 'penalty box timer': 'PBT', 'pbt': 'PBT', 'stats': 'STATS',
    'alternate nso': 'ALTN', 'altn': 'ALTN', 'alternate non skating official': 'ALTN',
}
NOT_APPLYING = ('i am not applying', 'not applying', 'n/a', 'none')


def find_columns(header, rules):
    """{field: column index} for the fields whose header is present."""
    columns = {}
    for index, cell in enumerate(header):
        text = normalise(cell)
        if not text:
            continue
        for field, rule in rules.items():
            if field not in columns and rule(text):
                columns[field] = index
    return columns


def parse_positions(text, kind):
    """(codes, unknown names) from a comma-separated list of position names or codes of one kind."""
    codes, unknown = [], []
    if normalise(text).startswith(NOT_APPLYING):
        return codes, unknown
    for part in (text or '').split(','):
        word = normalise(part)
        if not word:
            continue
        code = POSITION_WORDS.get(word)
        if code is None or KIND[code] != kind:
            unknown.append(part.strip())
        elif code not in codes:
            codes.append(code)
    return codes, unknown


def parse_officials(rows):
    """Officials from the responses tab: a list of dicts, plus warnings. Raises SheetProblem when it isn't a responses tab."""
    if not rows:
        raise SheetProblem('The tab is empty.')
    columns = find_columns(rows[0], OFFICIAL_COLUMNS)
    missing = [field for field in REQUIRED_OFFICIAL_COLUMNS if field not in columns]
    if missing:
        raise SheetProblem('This does not look like the officials form responses: no "Derby Name" column was found.')

    def cell(row, field):
        index = columns.get(field)
        return row[index].strip() if index is not None and index < len(row) else ''

    officials, warnings = [], []
    for number, row in enumerate(rows[1:], start=2):
        name = ' '.join(cell(row, 'derby_name').split())
        if not name:
            continue
        if not (cell(row, 'email') or cell(row, 'apply_as') or cell(row, 'cv') or cell(row, 'so_positions') or cell(row, 'nso_positions')):
            warnings.append(f'Row {number} ({name}): no answers were filled in, skipped.')
            continue
        so, unknown_so = parse_positions(cell(row, 'so_positions'), 'so')
        nso, unknown_nso = parse_positions(cell(row, 'nso_positions'), 'nso')
        for unknown in unknown_so + unknown_nso:
            warnings.append(f'Row {number} ({name}): unknown position "{unknown}" was skipped.')
        apply_as = normalise(cell(row, 'apply_as'))
        officials.append({
            'derby_name': name,
            'pronouns': cell(row, 'pronouns'),
            'league_name': ' '.join(cell(row, 'league').split()),
            'cv_url': cell(row, 'cv') if re.match(r'https?://\S+$', cell(row, 'cv')) else '',
            'cv_text': cell(row, 'cv') if not re.match(r'https?://\S+$', cell(row, 'cv')) else '',
            'email': cell(row, 'email'),
            'remarks': cell(row, 'remarks'),
            'applies_so': bool(so) or '(so)' in apply_as,
            'applies_nso': bool(nso) or '(nso)' in apply_as,
            'positions': so + nso,
        })
    return officials, warnings


# --- team rosters ---------------------------------------------------------------------------------------------------------------

def parse_rosters(rows):
    """Charters from a "Team Rosters" tab: [{'team_name', 'league_name', 'skaters': [...]}] (teams without skaters are left out)."""
    header_row = next((r for r in rows[:5] if sum(1 for c in r if normalise(c) == 'skater name') >= 1), None)
    if header_row is None:
        raise SheetProblem('This does not look like a team rosters tab: no "Skater Name" column was found.')
    header = [normalise(c) for c in header_row]
    header_index = rows.index(header_row)
    blocks = []
    for index, text in enumerate(header):
        if text.endswith('skater #') and index + 3 < len(header) and header[index + 1] == 'skater name':
            number_header = header_row[index].strip()
            team_header = header_row[index - 1] if index else ''
            team = re.sub(r'(?i)^.*list in order of skater number', '', team_header)
            team = re.sub(r'(?i)league team color\s*#?', '', team).strip()
            league = ''
            rest = re.sub(r'(?i)skater\s*#', '', number_header).strip()
            if team and team in rest:
                league = rest.split(team)[0].strip()
            blocks.append({'index': index, 'team_name': team, 'league_name': league})
    if not blocks:
        raise SheetProblem('No team blocks were found in the rosters tab.')
    charters = []
    for block in blocks:
        i = block['index']
        skaters = []
        for row in rows[header_index + 1:]:
            if len(row) <= i or i == 0 or not row[i - 1].strip().isdigit():
                break
            name = row[i + 1].strip() if len(row) > i + 1 else ''
            if not name:
                continue
            skaters.append({
                'derby_name': name,
                'derby_number': row[i].strip() if len(row) > i else '',
                'is_captain': (row[i + 2].strip().upper() == 'TRUE') if len(row) > i + 2 else False,
                'pronouns': row[i + 3].strip() if len(row) > i + 3 else '',
            })
        name = block['team_name']
        if skaters and name and normalise(name) != 'team name':
            charters.append({'team_name': name, 'league_name': block['league_name'], 'skaters': skaters})
    return charters
