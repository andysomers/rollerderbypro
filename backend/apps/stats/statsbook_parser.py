"""
Reads a WFTDA StatsBook (.xlsx): rosters, scores, line-ups and penalties.

Knows nothing about the database; see statsbook_import.py for storing the result.
Officials, reviews, expulsions and clocks are ignored on purpose.
"""
import zipfile
from dataclasses import dataclass, field
from datetime import date, datetime

from openpyxl import load_workbook

HOME = 'home'
AWAY = 'away'

# An actual StatsBook is under 2 MB, and about 18 MB unzipped.
MAX_FILE_SIZE = 10 * 1024 * 1024
MAX_UNZIPPED_SIZE = 100 * 1024 * 1024

JAMMER = 'jammer'
PIVOT = 'pivot'
BLOCKER = 'blocker'

# Where everything is in the sheets. Rows count from 1 (as in Excel), columns from 0.
PERIODS = (1, 2)
IGRF_ROSTER_ROWS = range(14, 34)
IGRF_TOTAL_ROWS = {1: 36, 2: 37}
IGRF_COLUMNS = {HOME: 1, AWAY: 8}
IGRF_POINTS_COLUMNS = {HOME: 2, AWAY: 9}
IGRF_PENALTIES_COLUMNS = {HOME: 5, AWAY: 11}
JAM_HEADER_ROWS = {1: 3, 2: 45}
JAM_ROWS = {1: range(4, 42), 2: range(46, 84)}
SCORE_COLUMNS = {HOME: 0, AWAY: 19}
SCORE_TRIPS = range(7, 16)
LINEUP_COLUMNS = {HOME: 0, AWAY: 26}
LINEUP_POSITIONS = ((2, JAMMER), (6, PIVOT), (10, BLOCKER), (14, BLOCKER), (18, BLOCKER))
LINEUP_BOXES = 3
PENALTY_ROWS = range(4, 44, 2)
PENALTY_COLUMNS = {(1, HOME): 0, (1, AWAY): 15, (2, HOME): 28, (2, AWAY): 43}
PENALTIES_PER_SKATER = 9

# Sheets to read, with the last row and the number of columns.
SHEETS = {'IGRF': (37, 12), 'Score': (83, 38), 'Lineups': (83, 48), 'Penalties': (43, 53)}


class StatsBookError(Exception):
    """The file can't be read as a completed StatsBook. The message is shown to the user."""


@dataclass
class ParsedSkater:
    number: str
    name: str = ''
    # Skaters marked with * on the roster are on the charter but did not skate.
    is_skating: bool = True


@dataclass
class ParsedScore:
    """What one jammer (or, after a star pass, the pivot) did in one jam."""
    period: int
    jam_number: int
    number: str
    is_star_pass: bool
    is_lost: bool
    is_lead: bool
    is_called: bool
    is_injury: bool
    is_no_initial: bool
    trips: list


@dataclass
class ParsedLineup:
    period: int
    jam_number: int
    number: str
    position: str
    box: str
    box_after_star_pass: str = ''


@dataclass
class ParsedPenalty:
    period: int
    jam_number: int | None
    number: str
    code: str


@dataclass
class ParsedTeam:
    league: str
    name: str
    skaters: dict = field(default_factory=dict)  # By skater number
    scores: list = field(default_factory=list)
    lineups: dict = field(default_factory=dict)  # By period, jam number and skater number
    penalties: list = field(default_factory=list)

    def __str__(self):
        return ' / '.join(part for part in (self.league, self.name) if part)


@dataclass
class ParsedStatsBook:
    date: date | None
    teams: dict  # By HOME and AWAY
    jams: set = field(default_factory=set)  # Of (period, jam number)
    warnings: list = field(default_factory=list)


def skater_key(number):
    """Skater number without the * that marks a charter skater who did not skate."""
    return number.replace('*', '').strip()


def parse_statsbook(file):
    return _Parser(_read_sheets(file)).parse()


def _read_sheets(file):
    """The cell values of the sheets we need, as rows of columns."""
    try:
        with zipfile.ZipFile(file) as archive:
            if sum(info.file_size for info in archive.infolist()) > MAX_UNZIPPED_SIZE:
                raise StatsBookError('This file is too large to be a StatsBook')
        file.seek(0)
        workbook = load_workbook(file, read_only=True, data_only=True)
        missing = [name for name in SHEETS if name not in workbook.sheetnames]
        if missing:
            raise StatsBookError(f'This is not a WFTDA StatsBook: no {", ".join(missing)} sheet')
        return {
            name: list(workbook[name].iter_rows(min_row=1, max_row=rows, max_col=columns, values_only=True))
            for name, (rows, columns) in SHEETS.items()
        }
    except StatsBookError:
        raise
    except Exception as error:  # A damaged file can fail anywhere in the zip, XML and Excel readers.
        raise StatsBookError('This file could not be read as an Excel (.xlsx) file') from error


def _text(value):
    """Cell value as text: skater numbers can be stored as numbers (12.0)."""
    if value is None:
        return ''
    if isinstance(value, float) and value.is_integer():
        value = int(value)
    return str(value).strip()


def _number(value):
    """Cell value as a whole number, or None."""
    try:
        return int(float(_text(value)))
    except (ValueError, OverflowError):
        return None


class _Parser:

    def __init__(self, sheets):
        self.sheets = sheets
        self.book = None

    def parse(self):
        self._check_layout()
        self._parse_igrf()
        for side in (HOME, AWAY):
            for period in PERIODS:
                self._parse_scores(side, period)
        if not self.book.jams:
            raise StatsBookError('No jams found: is this StatsBook filled in?')
        for side in (HOME, AWAY):
            for period in PERIODS:
                self._parse_lineups(side, period)
                self._parse_penalties(side, period)
                self._check_totals(side, period)
        return self.book

    def _cell(self, sheet, row, column):
        rows = self.sheets[sheet]
        # Blank rows and cells at the end of a sheet can be missing.
        return rows[row - 1][column] if row <= len(rows) and column < len(rows[row - 1]) else None

    def _warn(self, text):
        if text not in self.book.warnings:
            self.book.warnings.append(text)

    def _check_layout(self):
        """Refuse other StatsBook versions rather than reading the wrong cells."""
        expected = [('IGRF', 10, 0, 'league')]
        expected += [('Penalties', 3, column, '#') for column in PENALTY_COLUMNS.values()]
        for row in JAM_HEADER_ROWS.values():
            expected += [('Score', row, column, 'jam') for column in SCORE_COLUMNS.values()]
            expected += [('Lineups', row, column, 'jam') for column in LINEUP_COLUMNS.values()]
        for sheet, row, column, text in expected:
            if _text(self._cell(sheet, row, column)).lower() != text:
                raise StatsBookError(f'This StatsBook has an unknown layout ({sheet} sheet)')

    def _parse_igrf(self):
        played_on = self._cell('IGRF', 7, 1)
        teams = {}
        warnings = []
        for side, column in IGRF_COLUMNS.items():
            team = ParsedTeam(
                league=_text(self._cell('IGRF', 10, column)),
                name=_text(self._cell('IGRF', 11, column)),
            )
            for row in IGRF_ROSTER_ROWS:
                number = _text(self._cell('IGRF', row, column))
                key = skater_key(number)
                if not key:
                    continue
                if key in team.skaters:
                    warnings.append(f'{team}: skater {key} is on the roster twice')
                    continue
                team.skaters[key] = ParsedSkater(
                    key, _text(self._cell('IGRF', row, column + 1)), is_skating='*' not in number)
            teams[side] = team
        self.book = ParsedStatsBook(
            date=played_on.date() if isinstance(played_on, datetime) else None, teams=teams, warnings=warnings)

    def _skater(self, side, value, where):
        """Roster key of a skater number; numbers missing from the roster are added to it."""
        key = skater_key(_text(value))
        team = self.book.teams[side]
        if key not in team.skaters:
            team.skaters[key] = ParsedSkater(key)
            self._warn(f'{team}: skater {key} ({where}) is not on the roster')
        return key

    def _jam_rows(self, sheet, period, column):
        """Yields (row, jam number, is star pass) for every row a team filled in.

        A star pass takes an extra row: "SP" for the team that passed, "SP*" (nothing
        to read) for the other team.
        """
        jam_number = None
        for row in JAM_ROWS[period]:
            label = _text(self._cell(sheet, row, column)).upper()
            if label == 'SP':
                if jam_number is not None:
                    yield row, jam_number, True
            elif label and label != 'SP*':
                jam_number = _number(label)
                if jam_number is None:
                    self._warn(f'{sheet} sheet, row {row}: unknown jam number "{label}"')
                else:
                    yield row, jam_number, False

    def _parse_scores(self, side, period):
        column = SCORE_COLUMNS[side]
        team = self.book.teams[side]
        for row, jam_number, is_star_pass in self._jam_rows('Score', period, column):
            where = f'period {period} jam {jam_number}'
            self.book.jams.add((period, jam_number))
            # The columns start at trip 2: trip 1, the initial, doesn't score. Trips not made are blank.
            trips = [self._points(team, where, self._cell('Score', row, column + trip)) for trip in SCORE_TRIPS]
            while trips and trips[-1] is None:
                trips.pop()
            jammer = self._cell('Score', row, column + 1)
            if not skater_key(_text(jammer)):
                if any(trips):
                    self._warn(f'{team}: {sum(filter(None, trips))} points without a jammer number in {where}')
                continue
            lost, lead, called, injury, no_initial = (
                bool(_text(self._cell('Score', row, column + flag))) for flag in range(2, 7))
            team.scores.append(ParsedScore(
                period=period, jam_number=jam_number, number=self._skater(side, jammer, f'jammer, {where}'),
                is_star_pass=is_star_pass, is_lost=lost, is_lead=lead, is_called=called,
                is_injury=injury, is_no_initial=no_initial, trips=[trip or 0 for trip in trips]))

    def _points(self, team, where, value):
        text = _text(value)
        if not text:
            return None
        points = _number(text)
        if points is None:
            self._warn(f'{team}: unreadable points "{text}" in {where}')
        return points

    def _parse_lineups(self, side, period):
        column = LINEUP_COLUMNS[side]
        team = self.book.teams[side]
        for row, jam_number, is_star_pass in self._jam_rows('Lineups', period, column):
            where = f'period {period} jam {jam_number}'
            no_pivot = bool(_text(self._cell('Lineups', row, column + 1)))
            for offset, position in LINEUP_POSITIONS:
                value = self._cell('Lineups', row, column + offset)
                # "?" and the like: the line-up tracker missed the number.
                if not any(char.isalnum() for char in _text(value)):
                    continue
                if (period, jam_number) not in self.book.jams:
                    self._warn(f'{team}: line-up for {where}, which has no score')
                    self.book.jams.add((period, jam_number))
                number = self._skater(side, value, f'line-up, {where}')
                boxes = (_text(self._cell('Lineups', row, column + offset + i)) for i in range(1, LINEUP_BOXES + 1))
                box = ' '.join(mark for mark in boxes if mark)
                key = (period, jam_number, number)
                if key not in team.lineups:
                    if is_star_pass:
                        self._warn(f'{team}: skater {number} is only in the line-up after the star pass in {where}')
                    if position == PIVOT and no_pivot:
                        position = BLOCKER
                    team.lineups[key] = ParsedLineup(
                        period, jam_number, number, position,
                        box='' if is_star_pass else box, box_after_star_pass=box if is_star_pass else '')
                elif is_star_pass:
                    team.lineups[key].box_after_star_pass = box
                else:
                    self._warn(f'{team}: skater {number} is in the line-up twice in {where}')

    def _parse_penalties(self, side, period):
        column = PENALTY_COLUMNS[(period, side)]
        team = self.book.teams[side]
        for row in PENALTY_ROWS:
            number = self._cell('Penalties', row, column)
            for offset in range(1, PENALTIES_PER_SKATER + 1):
                # Two rows for each skater: the penalty codes, and the jams they were in.
                code = _text(self._cell('Penalties', row, column + offset))
                jam_text = _text(self._cell('Penalties', row + 1, column + offset))
                if not code and not jam_text:
                    continue
                if not skater_key(_text(number)):
                    self._warn(f'{team}: penalty without a skater number in period {period}')
                    continue
                key = self._skater(side, number, 'penalties')
                jam_number = _number(jam_text)
                if (period, jam_number) not in self.book.jams:
                    self._warn(f'{team}: skater {key} has a penalty in period {period} '
                               f'with an unknown jam number "{jam_text}"')
                    jam_number = None
                # "?" is also what StatsBooks have for a penalty with an unknown code.
                team.penalties.append(ParsedPenalty(period, jam_number, key, code.upper() or '?'))

    def _check_totals(self, side, period):
        """What we read should add up to the totals on the StatsBook's own front page."""
        team = self.book.teams[side]
        points = sum(sum(score.trips) for score in team.scores if score.period == period)
        penalties = sum(penalty.period == period for penalty in team.penalties)
        for name, found, columns in (('points', points, IGRF_POINTS_COLUMNS),
                                     ('penalties', penalties, IGRF_PENALTIES_COLUMNS)):
            total = _number(self._cell('IGRF', IGRF_TOTAL_ROWS[period], columns[side]))
            if total is not None and total != found:
                self._warn(f'{team}: the StatsBook reports {total} {name} in period {period}, but lists {found}')
