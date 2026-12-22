"""
Reading public Google Sheets for the planning import.

Only `docs.google.com` is used (the xlsx export redirects to a host cloud containers can't reach): the gviz CSV endpoint for the cell
values, and the `htmlview` page of a tab when the CSV answers with an error or when the formatting matters (a struck-through name in
an IGRF means the skater is not skating). The sheet
must be public; a private, missing or unrecognised sheet gives a `SheetProblem` with a message that says what to check ("needs manual
review"). Columns are found by header text (trimmed, case-insensitive), never by position. No AI is involved anywhere.
"""
import csv
import datetime
import html.parser
import io
import json
import re
import urllib.error
import urllib.parse
import urllib.request

from .positions import KIND, LEGACY_POSITIONS, POSITIONS

TIMEOUT = 30
SHEET_ID = re.compile(r'docs\.google\.com/spreadsheets/d/([A-Za-z0-9_-]{20,})')
# An uploaded .xlsx kept in Drive has no working `htmlview`; the editor page lists its tabs inside an embedded JSON string.
EDIT_TAB = re.compile(r'\[\d+,0,\\"(\d+)\\",\[\{\\"1\\":\[\[0,0,\\"((?:(?!\\"\]).)*)\\"\]')
TAB = re.compile(r'items\.push\(\{name: "((?:[^"\\]|\\.)*)",.*?gid: "(\d+)"', re.S)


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


def _unescape(name):
    """A tab name as the page writes it inside a JavaScript string (\\u0026, \\/, \\\")."""
    try:
        return json.loads(f'"{name}"')
    except ValueError:
        return name.replace('\\/', '/')


def fetch_tabs(sheet_id):
    """The tabs of a sheet as [(name, gid)]."""
    tabs = []
    for suffix in ('htmlview', 'htmlview?usp=sharing'):
        try:
            tabs = [(_unescape(name), gid) for name, gid in TAB.findall(_get(f'https://docs.google.com/spreadsheets/d/{sheet_id}/{suffix}'))]
        except SheetProblem as problem:
            if _is_private(problem):
                raise
        if tabs:
            return tabs
    # An uploaded .xlsx kept in Drive answers `htmlview` with a 500, but its editor page still lists the tabs.
    tabs = [(_unescape(name), gid) for gid, name in EDIT_TAB.findall(_get(f'https://docs.google.com/spreadsheets/d/{sheet_id}/edit'))]
    if not tabs:
        raise SheetProblem('No tabs found: is the sheet public?')
    return tabs


def _is_private(problem):
    return 'private or does not exist' in str(problem)


def fetch_rows(sheet_id, gid):
    """One tab as a list of rows (lists of strings); the page of the tab is read when the CSV export fails."""
    try:
        text = _get(f'https://docs.google.com/spreadsheets/d/{sheet_id}/gviz/tq?tqx=out:csv&gid={urllib.parse.quote(str(gid))}')
        return list(csv.reader(io.StringIO(text)))
    except SheetProblem as problem:
        if _is_private(problem):
            raise
        return fetch_grid(sheet_id, gid)[0]


def fetch_grid(sheet_id, gid):
    """One tab from its web page as (rows, struck): the rows as with the CSV and the (row, column) of every struck-through cell."""
    return parse_grid(_get(f'https://docs.google.com/spreadsheets/d/{sheet_id}/htmlview/sheet?headers=true&gid={urllib.parse.quote(str(gid))}'))


STRIKE_CLASS = re.compile(r'\.(s\d+)\{[^}]*text-decoration:\s*line-through')


class _GridParser(html.parser.HTMLParser):
    """The cells of the first table of a tab's page; colspan and rowspan are filled in, text only in the first covered cell."""

    def __init__(self, struck_classes):
        super().__init__()
        self.struck_classes, self.rows, self._row, self._cell, self._pending = struck_classes, [], None, None, {}

    def handle_starttag(self, tag, attrs):
        attrs = dict(attrs)
        if tag == 'tr':
            self._row = []
        elif tag in ('td', 'th') and self._row is not None:
            struck = bool(set((attrs.get('class') or '').split()) & self.struck_classes) or 'line-through' in (attrs.get('style') or '')
            self._cell = {'text': '', 'struck': struck, 'cs': int(attrs.get('colspan') or 1), 'rs': int(attrs.get('rowspan') or 1)}
        elif self._cell is not None:
            if tag == 'br':
                self._cell['text'] += ' '
            if 'line-through' in (attrs.get('style') or '') or set((attrs.get('class') or '').split()) & self.struck_classes:
                self._cell['struck'] = True

    def handle_data(self, data):
        if self._cell is not None:
            self._cell['text'] += data

    def handle_endtag(self, tag):
        if tag in ('td', 'th') and self._cell is not None and self._row is not None:
            self._row.append(self._cell)
            self._cell = None
        elif tag == 'tr' and self._row is not None:
            self.rows.append(self._row)
            self._row = None


def parse_grid(page):
    """(rows, struck) from the page of one tab. The first row (column letters) and the first column (row numbers) are left out."""
    parser = _GridParser(set(STRIKE_CLASS.findall(page)))
    parser.feed(page)
    rows, struck, spans = [], set(), {}
    for r, cells in enumerate(parser.rows[1:]):
        row, col = [], 0
        for cell in cells[1:]:
            while spans.get((r, col)):
                row.append('')
                col += 1
            text = cell['text'].replace('\xa0', ' ').strip()
            row.append(text)
            if cell['struck'] and text:
                struck.add((r, col))
            for dr in range(cell['rs']):
                for dc in range(cell['cs']):
                    if dr or dc:
                        spans[(r + dr, col + dc)] = True
            row.extend([''] * (cell['cs'] - 1))
            col += cell['cs']
        rows.append(row)
    if not rows:
        raise SheetProblem('The tab could not be read.')
    return rows, struck


def fetch_igrf(sheet_id, gid):
    """(rows, struck) of an IGRF tab: from the page of the tab (it shows what is struck through), else from the CSV without that information."""
    try:
        return fetch_grid(sheet_id, gid)
    except SheetProblem as problem:
        if _is_private(problem):
            raise
        return fetch_rows(sheet_id, gid), None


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
    'so_positions': lambda h: 'skating official' in h and 'non skating' not in h and 'position' in h,
    'nso_positions': lambda h: 'non skating official' in h and 'position' in h,
    'pronouns': lambda h: h.startswith('pronoun'),
    'remarks': lambda h: h.startswith('anything you would like to add') or h in ('remarks', 'comments'),
    # Wishes about positions and anything else: both are free text for the crew organisers.
    'wishes': lambda h: h.startswith('if there are positions you prefer'),
    'more_remarks': lambda h: h.startswith('is there anything else'),
}
REQUIRED_OFFICIAL_COLUMNS = ['derby_name']

# Position names as written in the form, and as codes.
POSITION_WORDS = {
    'hr': 'HR', 'head referee': 'HR', 'ipr': 'IPR', 'inside pack referee': 'IPR', 'jr': 'JR', 'jammer referee': 'JR',
    'opr': 'OPR', 'outside pack referee': 'OPR', 'alt': 'ALT', 'alternate': 'ALT', 'ref alternate': 'ALT',
    'head nso': 'HNSO', 'hnso': 'HNSO', 'head non skating official': 'HNSO', 'penalty wrangler': 'PW', 'pw': 'PW',
    'jam timer': 'JT', 'jt': 'JT', 'penalty lineup tracker': 'PLT', 'penalty lineup tracker (on paper)': 'PLT',
    'penalty line-up tracker': 'PLT', 'plt': 'PLT', 'eplt': 'PLT', 'e plt': 'PLT', 'electronic plt': 'PLT', 'scoreboard operator': 'SBO', 'sbo': 'SBO', 'scorekeeper': 'SK', 'sk': 'SK',
    'penalty box manager': 'PBM', 'pbm': 'PBM', 'penalty box timer': 'PBT', 'pbt': 'PBT', 'stats': 'STATS',
    'alternate nso': 'ALTN', 'altnso': 'ALTN', 'alt nso': 'ALTN', 'altn': 'ALTN', 'alternate non skating official': 'ALTN',
}
NOT_APPLYING = ('i am not applying',)
NOT_APPLYING_EXACT = ('not applying', 'n/a', 'none', 'no', '-')


def find_columns(header, rules):
    """{field: column index} for the fields whose header is present."""
    columns = {}
    for index, cell in enumerate(header):
        text = normalise(cell).replace('-', ' ')
        if not text:
            continue
        for field, rule in rules.items():
            if field not in columns and rule(text):
                columns[field] = index
    return columns


def clip(value, length, what, warnings):
    """A value cut to the length the table allows, with a warning."""
    if len(value) > length:
        warnings.append(f'{what} is longer than {length} characters and was shortened.')
        return value[:length]
    return value


def position_columns(header):
    """{column index: position code} for a form that asks one question per position (a grid: "Which positions? [HR]").

    The position is the text in square brackets, or the whole header when that is a position name. Matched by name, never by place."""
    columns = {}
    for index, cell in enumerate(header):
        text = normalise(cell).replace('-', ' ')
        bracket = re.findall(r'\[([^\]]+)\]\s*$', text)
        word = normalise(re.sub(r'\s*\((?:c|paper|on paper|e|electronic)\)\s*', '', bracket[-1] if bracket else text))  # "(C)HR", "PLT (paper)"
        code = POSITION_WORDS.get(word)
        if code == 'ALT' and 'non skating' in text:
            code = 'ALTN'  # both alternates are called [ALT]: the question says which one it is
        if code and code not in columns.values():
            columns[index] = code
    return columns


def parse_choice(text):
    """1 for "I apply", 2 for "I apply, but prefer another position", None for "not applying" or an empty or unknown answer."""
    answer = normalise(text).replace('-', ' ')
    if not answer or 'not apply' in answer or "don't apply" in answer or 'do not apply' in answer:
        return None
    if 'prefer another' in answer or 'but prefer' in answer:
        return 2
    return 1 if answer.startswith('i apply') or answer in ('apply', 'yes') else None


def parse_positions(text, kind):
    """(codes, unknown names) from a comma-separated list of position names or codes of one kind."""
    codes, unknown = [], []
    if normalise(text).startswith(NOT_APPLYING) or normalise(text) in NOT_APPLYING_EXACT:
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
    per_position = position_columns(rows[0])
    missing = [field for field in REQUIRED_OFFICIAL_COLUMNS if field not in columns]
    if missing:
        raise SheetProblem('This does not look like the officials form responses: no "Derby Name" column was found.')

    def cell_at(row, index):
        return row[index].strip() if index < len(row) else ''

    def cell(row, field):
        index = columns.get(field)
        return cell_at(row, index) if index is not None else ''

    officials, warnings = [], []
    for number, row in enumerate(rows[1:], start=2):
        name = ' '.join(cell(row, 'derby_name').split())
        if not name:
            continue
        answered = any(cell_at(row, index) for index in per_position)
        if not (cell(row, 'email') or cell(row, 'apply_as') or cell(row, 'cv') or cell(row, 'so_positions') or cell(row, 'nso_positions') or answered):
            warnings.append(f'Row {number} ({name}): no answers were filled in, skipped.')
            continue
        levels = {}
        if per_position:
            for index, code in per_position.items():
                choice = parse_choice(cell_at(row, index))
                if choice:
                    levels[code] = choice
            so = [code for code, _, kind in POSITIONS if kind == 'so' and code in levels]
            nso = [code for code, _, kind in POSITIONS + LEGACY_POSITIONS if kind == 'nso' and code in levels]
        else:
            so, unknown_so = parse_positions(cell(row, 'so_positions'), 'so')
            nso, unknown_nso = parse_positions(cell(row, 'nso_positions'), 'nso')
            for unknown in unknown_so + unknown_nso:
                warnings.append(f'Row {number} ({name}): unknown position "{unknown}" was skipped.')
        apply_as = normalise(cell(row, 'apply_as'))
        where = f'Row {number} ({name[:30]})'
        officials.append({
            'derby_name': clip(name, 100, f'{where}: derby name', warnings),
            'pronouns': clip(cell(row, 'pronouns'), 50, f'{where}: pronouns', warnings),
            'league_name': clip(' '.join(cell(row, 'league').split()), 100, f'{where}: league', warnings),
            'cv_url': clip(cell(row, 'cv'), 500, f'{where}: CV link', warnings) if re.match(r'https?://\S+$', cell(row, 'cv')) else '',
            'cv_text': cell(row, 'cv') if not re.match(r'https?://\S+$', cell(row, 'cv')) else '',
            'email': clip(cell(row, 'email'), 254, f'{where}: email', warnings),
            'remarks': ' / '.join(t for t in (cell(row, 'remarks'), cell(row, 'wishes'), cell(row, 'more_remarks')) if t),
            'applies_so': bool(so) or '(so)' in apply_as,
            'applies_nso': bool(nso) or '(nso)' in apply_as,
            'positions': so + nso,
            'position_levels': levels,
        })
    return officials, warnings


# --- team rosters ---------------------------------------------------------------------------------------------------------------

def parse_rosters(rows):
    """Charters from a "Team Rosters" tab ([{'team_name', 'league_name', 'skaters': [...]}], teams without skaters left out) and warnings."""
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
    charters, warnings = [], []
    for block in blocks:
        i = block['index']
        skaters = []
        empty_rows = 0
        for row in rows[header_index + 1:]:
            cells = row[i - 1:i + 4] if len(row) > i else []
            skater_name = row[i + 1].strip() if len(row) > i + 1 else ''
            if i == 0 or skater_name.lower() == 'name' or (len(row) > i and row[i].strip().lower() == 'name'):
                break  # the next table (staff, bench) starts here
            if not skater_name:
                if row and not any(c.strip() for c in cells) and len(skaters) + empty_rows < 40:
                    empty_rows += 1  # a gap inside the list
                    continue
                if not cells:
                    break
                continue
            skaters.append({
                'derby_name': clip(skater_name, 100, f'Roster {block["team_name"]}: {skater_name[:30]}', warnings),
                'derby_number': clip(row[i].strip() if len(row) > i else '', 20, f'Roster {block["team_name"]}: number of {skater_name[:30]}', warnings),
                'is_captain': (row[i + 2].strip().upper() == 'TRUE') if len(row) > i + 2 else False,
                'pronouns': clip(row[i + 3].strip() if len(row) > i + 3 else '', 50, f'Roster {block["team_name"]}: pronouns of {skater_name[:30]}', warnings),
            })
        name = block['team_name']
        if skaters and name and normalise(name) != 'team name':
            charters.append({'team_name': name, 'league_name': block['league_name'], 'skaters': skaters})
    return charters, warnings


# --- IGRF (WFTDA game report form) ---------------------------------------------------------------------------------------------------

def _first_filled(row, start=0):
    return next((c.strip() for c in row[start:] if c.strip()), '')


def _parse_date(text):
    for pattern in ('%Y-%m-%d', '%d/%m/%Y', '%m/%d/%Y', '%d-%m-%Y', '%B %d, %Y', '%d %B %Y'):
        try:
            return datetime.datetime.strptime(text.strip(), pattern).date()
        except ValueError:
            continue
    return None


def _parse_time(text):
    for pattern in ('%I:%M %p', '%H:%M', '%I %p', '%I:%M%p'):
        try:
            return datetime.datetime.strptime(text.strip().upper(), pattern).time()
        except ValueError:
            continue
    return None


def parse_igrf(rows, struck=None):
    """Venue, game number, date/time, both teams and their skaters from the IGRF tab; found by its labels, not by position.

    `struck` is the set of (row, column) of struck-through cells (None when the formatting could not be read). A skater whose name or
    number is struck through is not skating this game (`'skating': False`) but stays on the charter.

    Returns ({'venue', 'game_number', 'start' (naive datetime or None), 'charters': [{'team_name', 'league_name', 'skaters': [...]}]}, warnings).
    Names of officials, legal names and signatures in the form are never read.
    """
    warnings = []
    header_index = next((i for i, r in enumerate(rows) if sum(1 for c in r if normalise(c) == 'skater #') >= 2), None)
    if header_index is None:
        raise SheetProblem('This does not look like an IGRF tab: no "Skater #" columns for two teams were found.')
    header = [normalise(c) for c in rows[header_index]]
    number_cols = [i for i, c in enumerate(header) if c == 'skater #'][:2]
    name_cols = [i for i, c in enumerate(header) if c == 'skater name'][:2]
    if len(name_cols) < 2:
        raise SheetProblem('This does not look like an IGRF tab: no "Skater Name" columns for two teams were found.')

    def labelled(label):
        """The values of the row that starts with `label` (above the skaters), one per team, in the columns of the skater numbers."""
        row = next((r for r in rows[:header_index] if r and normalise(r[0]) == label), None)
        if row is None:
            return ['', '']
        return [row[c].strip() if len(row) > c else '' for c in number_cols]

    leagues, teams = labelled('league'), labelled('team')
    if not all(teams):
        raise SheetProblem('The IGRF has no team name for both teams.')

    top = rows[0] if rows else []
    venue = ''
    for cell in top:
        if 'venue name' in normalise(cell):
            venue = re.split(r'(?i)\s*venue name', cell)[0].strip()
            break
    game_number = None
    for cell in top:
        found = re.match(r'\s*(\d+)\s+game\s*#', cell, re.I)
        if found:
            game_number = int(found.group(1))
    for r in range(1, header_index):  # the page of a tab has the value in the row above its label (the CSV merges both into the top cell)
        for c, cell in enumerate(rows[r]):
            above = rows[r - 1][c].strip() if c < len(rows[r - 1]) else ''
            if not venue and normalise(cell) == 'venue name':
                venue = above
            if game_number is None and normalise(cell) == 'game #' and above.isdigit():
                game_number = int(above)
    start = None
    for row in rows[:header_index]:
        if row and normalise(row[0]) == 'date:':
            raw = _first_filled(row, 1)
            day = _parse_date(raw)
            slash = re.match(r'^\s*(\d{1,2})[/-](\d{1,2})[/-]\d{4}\s*$', raw)
            if day and slash and slash.group(1) != slash.group(2) and int(slash.group(1)) <= 12 and int(slash.group(2)) <= 12:
                warnings.append(f'The date "{raw.strip()}" could be day/month or month/day; it was read as day/month. Check the game date.')
            when = next((t for t in (_parse_time(c) for c in row[2:] if c.strip()) if t), None)
            if day:
                start = datetime.datetime.combine(day, when or datetime.time(0, 0))
            if when is None:
                warnings.append('The IGRF has no start time; the game starts at 00:00.')
            break
    if start is None:
        warnings.append('The IGRF has no date; the game was not given a start time.')

    charters = []
    for side in range(2):
        skaters = []
        for row_index, row in enumerate(rows[header_index + 1:], start=header_index + 1):
            if not row or not row[0].strip().isdigit():
                if skaters or (row and normalise(row[0]).startswith('section')):
                    break
                continue
            name = row[name_cols[side]].strip() if len(row) > name_cols[side] else ''
            if not name:
                continue
            number = row[number_cols[side]].strip().rstrip('*').strip() if len(row) > number_cols[side] else ''
            label = f'IGRF {teams[side]}: {name[:30]}'
            skaters.append({
                'derby_name': clip(name, 100, label, warnings), 'derby_number': clip(number, 20, label, warnings),
                'is_captain': False, 'pronouns': '',
                'skating': not (struck and ((row_index, name_cols[side]) in struck or (row_index, number_cols[side]) in struck)),
            })
        charters.append({'team_name': clip(teams[side], 100, 'IGRF team name', warnings), 'league_name': clip(leagues[side], 100, 'IGRF league', warnings), 'skaters': skaters})
    if normalise(charters[0]['team_name']) == normalise(charters[1]['team_name']):
        raise SheetProblem('Both teams in the IGRF have the same name.')
    return {'venue': clip(venue, 200, 'IGRF venue', warnings), 'game_number': game_number, 'start': start, 'charters': charters}, warnings
