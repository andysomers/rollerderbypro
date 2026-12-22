"""Writing parsed sheet rows into the planning tables. Repeatable: new rows are added, existing ones updated, hand edits kept."""
import datetime
import difflib
import re
import time
import zoneinfo

from django.db import transaction

from .purge import contacts_expired
from . import sheets
from .models import MAX_CHARTER_SKATERS, Charter, CharterSkater, CrewAssignment, Official, OfficialApplication, PlannedGame, RosterEntry

IMPORTED_FIELDS = ('pronouns', 'league_name', 'cv_url')


def _team_key(name):
    """A team name as compared between games: case, spacing and punctuation don't matter."""
    return re.sub(r'[\W_]+', ' ', name).strip().casefold()


_TEAM_SEPARATORS = re.compile(r'\s*(?:[/|:()\[\]]|\s[-\u2013\u2014]\s)\s*')
FUZZY_RATIO = 0.88
MAX_PREVIEW_TABS = 15  # one preview request holds a web worker: read only this many tabs, and stop after PREVIEW_SECONDS
PREVIEW_SECONDS = 45


def split_team(team_name, league_name=''):
    """(league, team) of a team cell: an IGRF may hold "League / team name" there, which is split on the first "/"."""
    league, sep, team = team_name.partition('/')
    if sep and team.strip():
        return league.strip() or league_name, team.strip()
    return league_name, team_name.strip()


def _team_parts(team_name, league_name):
    """The comparable spellings of a team cell: the whole text, each part of "League / team", "League - team" or "team (League)", and the text without the league's words."""
    parts = {_team_key(p) for p in _TEAM_SEPARATORS.split(team_name)}
    parts.add(_team_key(team_name))
    league_words = set(_team_key(league_name).split())
    if league_words:
        parts.add(' '.join(w for w in _team_key(team_name).split() if w not in league_words))
    return {p for p in parts if len(p) >= 3}


def _distinct_suffix(x, y):
    """True when two names differ only by a trailing letter or number ("Crime City A" and "Crime City B"): different teams, not a typo."""
    xs, ys = x.split(), y.split()
    return len(xs) == len(ys) > 1 and xs[:-1] == ys[:-1] and xs[-1] != ys[-1] and (len(xs[-1]) <= 2 or len(ys[-1]) <= 2 or xs[-1].isdigit() or ys[-1].isdigit())


def _same_team(a_name, a_league, b_name, b_league):
    """Fuzzy: the same once the league is split off, or nearly the same spelling (typos, a missing letter).

    Names that differ only by a last letter or number ("A" / "B") are different teams (a team name is unique within an event)."""
    a_parts, b_parts = _team_parts(a_name, a_league), _team_parts(b_name, b_league)
    if a_parts & b_parts:
        return True
    if any(_distinct_suffix(x, y) for x in a_parts for y in b_parts):
        return False
    return any(difflib.SequenceMatcher(None, x, y).ratio() >= FUZZY_RATIO for x in a_parts for y in b_parts)


def find_charter(event, team_name, league_name=''):
    """The charter of this event for a team (a team playing several games of an event keeps one charter), or None.

    Matching is as fuzzy as is safe: case, spacing and punctuation don't matter, "League / team name" matches the plain team name, and near-identical spellings match."""
    return next((c for c in Charter.objects.filter(event=event) if _same_team(team_name, league_name, c.team_name, c.league_name)), None)


@transaction.atomic
def import_officials(event, parsed, apply_for=()):
    """Add new officials, update existing ones of this event (matched by derby name) without touching hand-edited fields, and record applications.

    An application of an official who is already planned in a crew of the event is not changed; the difference is returned in
    `conflicts` and applied only when its id is in `apply_for` (the user chose to).
    """
    keep_email = not contacts_expired(event)
    summary = {'officialsCreated': 0, 'officialsUpdated': 0, 'applicationsCreated': 0, 'applicationsUpdated': 0, 'cvTextOnly': [], 'conflicts': [], 'applicationsKept': []}
    for item in parsed:
        pool = Official.objects.filter(event=event)
        official = pool.filter(sheet_name__iexact=item['derby_name']).first() or pool.filter(derby_name__iexact=item['derby_name']).first()
        if official is not None and not official.sheet_name:
            official.sheet_name = item['derby_name']
            official.save(update_fields=['sheet_name'])
        if official is None:
            official = Official.objects.create(
                event=event, derby_name=item['derby_name'], sheet_name=item['derby_name'], pronouns=item['pronouns'], league_name=item['league_name'], cv_url=item['cv_url'])
            summary['officialsCreated'] += 1
        else:
            changed = []
            for field in IMPORTED_FIELDS:
                value = item[field]
                # An empty answer never erases what is known, and fields edited by hand are protected.
                if value and field not in official.manual_fields and getattr(official, field) != value:
                    setattr(official, field, value)
                    changed.append(field)
            if changed:
                official.save(update_fields=changed)
                summary['officialsUpdated'] += 1
        if item['cv_text'] and not item['cv_url']:
            summary['cvTextOnly'].append(item['derby_name'])
        incoming = {
            'applies_so': item['applies_so'], 'applies_nso': item['applies_nso'], 'positions': item['positions'],
            'position_levels': item['position_levels'],
            'remarks': item['remarks'], 'email': item['email'] if keep_email else '',
        }
        application = OfficialApplication.objects.filter(event=event, official=official).first()
        if application is None:
            OfficialApplication.objects.create(event=event, official=official, cv_text=item['cv_text'] if keep_email else '', **incoming)
            summary['applicationsCreated'] += 1
            continue
        if item['cv_text'] and keep_email and application.cv_text != item['cv_text']:
            application.cv_text = item['cv_text']  # only read for experience hints, so never a conflict
            application.save(update_fields=['cv_text'])
        if application.status != 'active':
            # Withdrawn or not considered by the crew: the sheet never brings the application back.
            summary['applicationsKept'].append(official.derby_name)
            continue
        if not application.position_levels and incoming['positions'] == application.positions and incoming['position_levels']:
            # Applications from before choice levels existed get them without it counting as a change of the application.
            application.position_levels = incoming['position_levels']
            application.save(update_fields=['position_levels'])
        changes = {field: value for field, value in incoming.items() if getattr(application, field) != value}
        if not changes:
            continue
        # Someone already planned this official in a crew: the sheet only changes the application when the user chooses so.
        if CrewAssignment.objects.filter(official=official, game__event=event).exists() and application.id not in apply_for:
            summary['conflicts'].append({
                'applicationId': application.id, 'official': official.derby_name,
                'current': {field: getattr(application, field) for field in changes},
                'incoming': changes,
            })
            continue
        for field, value in changes.items():
            setattr(application, field, value)
        application.save(update_fields=list(changes))
        summary['applicationsUpdated'] += 1
    return summary


@transaction.atomic
def import_rosters(event, parsed):
    """Add the sheet's teams as charters and their new skaters (up to 20); existing charters and skaters are left as they are."""
    return _import_rosters(event, parsed)[0]


def _import_rosters(event, parsed):
    """`import_rosters` and the charter of every item, in order."""
    summary = {'chartersCreated': 0, 'skatersAdded': 0, 'skatersSkipped': []}
    charters = []
    for item in parsed:
        charter = find_charter(event, item['team_name'], item['league_name'])
        if charter is None:
            league, team = split_team(item['team_name'], item['league_name'])
            charter = Charter.objects.create(event=event, team_name=team[:100], league_name=league[:100])
            summary['chartersCreated'] += 1
        charters.append(charter)
        known = {s.derby_name.lower() for s in charter.skaters.all()}
        count = charter.skaters.count()
        for skater in item['skaters']:
            if skater['derby_name'].lower() in known:
                continue
            if count >= MAX_CHARTER_SKATERS:
                summary['skatersSkipped'].append(f'{item["team_name"]}: {skater["derby_name"]}')
                continue
            CharterSkater.objects.create(charter=charter, **{k: v for k, v in skater.items() if k != 'skating'})
            known.add(skater['derby_name'].lower())
            count += 1
            summary['skatersAdded'] += 1
    return summary, charters


@transaction.atomic
def import_igrf(event, parsed, timezone_name='UTC'):
    """Fill charters and the game roster from an IGRF: both teams as charters, the game they play, and who is on its roster.

    Charters and skaters follow `import_rosters`; the game is the one between these two charters (or a new one) and a side that already has a roster is left alone, so hand edits survive importing again.
    """
    summary, charters = _import_rosters(event, parsed['charters'])
    if charters[0].pk == charters[1].pk:
        raise sheets.SheetProblem(f'Both teams of this game report ({parsed["charters"][0]["team_name"]} and {parsed["charters"][1]["team_name"]}) match the same charter of the event. Nothing was imported; rename one of the charters.')
    games = PlannedGame.objects.filter(event=event, home_charter=charters[0], away_charter=charters[1])
    if parsed['game_number']:
        games = games.filter(sequence=parsed['game_number'])  # the same two teams can meet twice in one event
    game = games.first()
    try:
        zone = zoneinfo.ZoneInfo(timezone_name)
    except (zoneinfo.ZoneInfoNotFoundError, ValueError):
        zone = zoneinfo.ZoneInfo('UTC')
    if not event.time_zone and timezone_name != 'UTC' and zone.key == timezone_name:
        event.time_zone = timezone_name  # the days of this event's games are counted in the zone the sheet's times are in
        event.save(update_fields=['time_zone'])
    start = parsed['start'] and parsed['start'].replace(tzinfo=zone).astimezone(datetime.timezone.utc)
    if game is None:
        game = PlannedGame(event=event, home_charter=charters[0], away_charter=charters[1])
        summary['gameCreated'] = True
    else:
        summary['gameCreated'] = False
    game.home_team_name, game.away_team_name = charters[0].team_name, charters[1].team_name
    if summary['gameCreated']:
        game.venue = parsed['venue'] or game.venue
        game.sequence = parsed['game_number'] or 1
        game.start_time = start or datetime.datetime.combine(event.start_date, datetime.time(0, 0), tzinfo=datetime.timezone.utc)
    else:  # an existing game keeps what was edited by hand: an import only fills what is empty
        game.venue = game.venue or parsed['venue']
        game.sequence = game.sequence or parsed['game_number'] or 1
        game.start_time = game.start_time or start
    game.save()
    for side, charter, item in zip((RosterEntry.HOME, RosterEntry.AWAY), charters, parsed['charters'], strict=True):
        if RosterEntry.objects.filter(game=game, side=side).exists():
            summary['rosterKept'] = True  # planned by hand already: an import never changes it
            continue
        names = {s['derby_name'].lower() for s in item['skaters'] if s.get('skating', True)}  # struck through in the IGRF: on the charter only
        for skater in charter.skaters.all():
            if skater.derby_name.lower() in names:
                RosterEntry.objects.get_or_create(game=game, side=side, charter_skater=skater)
    if parsed['venue'] and not event.venue:
        event.venue = parsed['venue']
        event.save(update_fields=['venue'])
    summary['notSkating'] = [f'{c["team_name"]}: {s["derby_name"]}' for c in parsed['charters'] for s in c['skaters'] if not s.get('skating', True)]
    summary.update({'gameId': game.id, 'rosterSkaters': RosterEntry.objects.filter(game=game).count(),
                    'rosterTeams': RosterEntry.objects.filter(game=game).values('side').distinct().count()})
    return summary


def preview_tabs(event, sheet_id, facts=None):
    """Recognise what each tab of the sheet is (an IGRF, the officials form answers or team rosters) and say what importing it would do."""
    items, problems = [], []
    tabs = sheets.fetch_tabs(sheet_id)
    deadline = time.monotonic() + PREVIEW_SECONDS
    if len(tabs) > MAX_PREVIEW_TABS:
        problems.append(f'only the first {MAX_PREVIEW_TABS} of {len(tabs)} tabs were read')
        tabs = tabs[:MAX_PREVIEW_TABS]
    for name, gid in tabs:
        if time.monotonic() > deadline:
            problems.append('Google answered slowly, the remaining tabs were not read')
            break
        try:
            rows = sheets.fetch_rows(sheet_id, gid)
        except sheets.SheetProblem as problem:
            problems.append(f'{name}: {problem}')
            continue
        for kind, parse in (('igrf', sheets.parse_igrf), ('officials', sheets.parse_officials), ('rosters', sheets.parse_rosters)):
            try:
                parsed, warnings = parse(rows)
            except sheets.SheetProblem:
                continue
            if kind == 'igrf':
                try:
                    parsed, warnings = sheets.parse_igrf(*sheets.fetch_igrf(sheet_id, gid))  # again, now with the struck-through cells
                except sheets.SheetProblem:
                    pass
                home, away = parsed['charters']
                if facts is not None:
                    facts.setdefault('venues', []).append(parsed['venue'])
                    if parsed['start']:
                        facts.setdefault('dates', []).append(parsed['start'].date().isoformat())
                skating = sum(1 for c in parsed['charters'] for s in c['skaters'] if s.get('skating', True))
                when = parsed['start'].strftime('%Y-%m-%d %H:%M') if parsed['start'] else 'no date'
                summary = f'{home["team_name"]} vs {away["team_name"]}, game {parsed["game_number"] or 1}, {when}, {skating} skaters' + (f', {len(home["skaters"]) + len(away["skaters"]) - skating} not skating' if skating != len(home['skaters']) + len(away['skaters']) else '')
            elif kind == 'officials':
                known = 0 if event is None else sum(
                    1 for p in parsed if Official.objects.filter(event=event, derby_name__iexact=p['derby_name']).exists()
                    or Official.objects.filter(event=event, sheet_name__iexact=p['derby_name']).exists())
                summary = f'{len(parsed)} applicants, {len(parsed) - known} new officials'
            else:
                if not parsed:
                    continue
                summary = f'{len(parsed)} teams, {sum(len(c["skaters"]) for c in parsed)} skaters'
            items.append({'tab': name, 'kind': kind, 'summary': summary, 'warnings': warnings})
            break
    if not items and problems:
        raise sheets.SheetProblem(f'The sheet could not be read completely ({problems[0]}).')
    return items


def propose_event(facts):
    """The venue (the most common one in the IGRF tabs) and the first and last game date, for starting an event from a sheet."""
    warnings = []
    counts = {}
    for venue in facts.get('venues', []):
        if venue:
            counts[venue] = counts.get(venue, 0) + 1
    venue = max(counts, key=counts.get) if counts else ''
    if len(counts) > 1:
        warnings.append(f'The game reports name different venues ({", ".join(counts)}); "{venue}" is used. Check the venue.')
    dates = sorted(facts.get('dates', []))
    return {'venue': venue, 'startDate': dates[0] if dates else '', 'endDate': dates[-1] if dates else ''}, warnings
