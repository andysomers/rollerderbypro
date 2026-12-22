"""Event crews, their members, event roles, the game-to-crew links and the proposal for the games' crews (see proposal.py)."""
import json

from django.db import IntegrityError, transaction
from django.db.models import F
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.users.scopes import Scope

from .models import CrewAssignment, CrewChange, EventCrew, EventCrewMember, EventRole, GameCrew, Official
from .positions import HEAD_POSITIONS, KIND, SLOTS
from .proposal import build_proposal
from .serializers import EventCrewMemberSerializer, EventCrewSerializer, EventRoleSerializer
from .views import (
    actor_name, can, crew_conflict, crud, forbidden, int_param, log_change, log_event_change, not_found, scoped_events, scoped_games,
    scoped_officials, snapshot,
)


def scoped_event_crews(user):
    return EventCrew.objects.filter(event__in=scoped_events(user))


def conflict_safe(call):
    """A database refusal from two people editing at once (a place pinned or filled twice) is a conflict, not a crash."""
    try:
        with transaction.atomic():
            return call()
    except IntegrityError:
        return crew_conflict('Someone else just changed this. Reload and try again.')


def game_label(game):
    return f'{game.home_team_name or "?"} - {game.away_team_name or "?"}' if (game.home_team_name or game.away_team_name) else f'game {game.sequence}'


@api_view(['GET', 'POST', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def event_crews(request):
    """The crews of an event (`?eventId=`) with their members and games. Any number of crews; rename them freely."""
    def by_event(qs, params):
        event_id = int_param(params, 'eventId')
        return qs if event_id is None else qs.filter(event_id=event_id)

    def after_save(user, crew, previous):
        text = f'added crew {crew.name}' if previous is None else f'renamed crew {previous} to {crew.name}' if previous != crew.name else None
        if text:
            log_event_change(crew.event, user, text)

    def before_delete(user, crew):
        log_event_change(crew.event, user, f'removed crew {crew.name}')

    qs = scoped_event_crews(request.user).prefetch_related('members', 'game_links')
    return conflict_safe(lambda: crud(request, qs, EventCrewSerializer, list_filter=by_event, after_save=after_save, before_delete=before_delete))


@api_view(['GET', 'POST', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def event_crew_members(request):
    """Officials in a crew by position. A pinned member (`pinSlot`) takes that place in every game of the crew."""
    def by_crew(qs, params):
        crew_id, event_id = int_param(params, 'crewId'), int_param(params, 'eventId')
        qs = qs if crew_id is None else qs.filter(crew_id=crew_id)
        return qs if event_id is None else qs.filter(crew__event_id=event_id)

    def describe(member):
        extras = ', '.join(x for x in ('head' if member.position in HEAD_POSITIONS else '', f'pinned to {member.pin_slot}' if member.pin_slot else '') if x)
        return f'{member.official_name} as {member.position}{f" ({extras})" if extras else ""} in crew {member.crew.name}'

    def after_save(user, member, previous):
        log_event_change(member.crew.event, user, f'{"added" if previous is None else "changed"} {describe(member)}')

    def before_delete(user, member):
        log_event_change(member.crew.event, user, f'removed {member.official_name} as {member.position} from crew {member.crew.name}')

    qs = EventCrewMember.objects.filter(crew__in=scoped_event_crews(request.user)).select_related('crew__event')
    return conflict_safe(lambda: crud(request, qs, EventCrewMemberSerializer, list_filter=by_crew, after_save=after_save, before_delete=before_delete))


@api_view(['GET', 'POST', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def event_roles(request):
    """Roles for the whole event: THREF, THNSO and STATS. A place is picked automatically unless a `slot` is sent."""
    def by_event(qs, params):
        event_id = int_param(params, 'eventId')
        return qs if event_id is None else qs.filter(event_id=event_id)

    def after_save(user, role, previous):
        log_event_change(role.event, user, f'{"set" if previous is None else "changed"} {role.official_name} as {role.role}')

    def before_delete(user, role):
        log_event_change(role.event, user, f'removed {role.official_name} as {role.role}')

    qs = EventRole.objects.filter(event__in=scoped_events(request.user))
    return conflict_safe(lambda: crud(request, qs, EventRoleSerializer, list_filter=by_event, after_save=after_save, before_delete=before_delete))


def game_crew_data(link):
    return {'gameId': link.game_id, 'crewId': link.crew_id, 'pins': link.pins}


def valid_pins(pins, event):
    """The cleaned list of game pins, or an error message."""
    if not isinstance(pins, list):
        return None, 'pins must be a list'
    cleaned = {}
    for pin in pins:
        if not isinstance(pin, dict) or not isinstance(pin.get('position'), str) or pin['position'] not in SLOTS or pin['position'] not in KIND:
            return None, 'Every pin needs a position'
        slot, official_id = pin.get('slot'), pin.get('officialId')
        if not isinstance(slot, int) or isinstance(slot, bool) or not 1 <= slot <= SLOTS[pin['position']]:
            return None, f'{pin["position"]} has {SLOTS[pin["position"]]} place(s) in a game'
        if official_id is not None and (not isinstance(official_id, int) or isinstance(official_id, bool)
                                        or not Official.objects.filter(pk=official_id, event=event).exists()):
            return None, 'Official not found in this event'
        cleaned[(pin['position'], slot)] = {'position': pin['position'], 'slot': slot, 'officialId': official_id}
    return list(cleaned.values()), None


@api_view(['GET', 'PUT'])
@permission_classes([IsAuthenticated])
def game_crews(request):
    """Which crew works which game (optional), and the game's own pins.

    GET `?eventId=` lists {gameId, crewId, pins} for the games that have a link. PUT `?gameId=` with {crewId (or null), pins: [{position,
    slot, officialId}]} sets them; a pin with officialId null clears the crew's pin for that place in this game. Games can be swapped
    between crews freely.
    """
    user = request.user
    if not can(user, Scope.PLANNING_WRITE if request.method == 'PUT' else Scope.PLANNING_READ):
        return forbidden()
    if request.method == 'GET':
        links = GameCrew.objects.filter(game__in=scoped_games(user))
        event_id = int_param(request.query_params, 'eventId')
        if event_id is not None:
            links = links.filter(game__event_id=event_id)
        return Response([game_crew_data(link) for link in links.order_by('game_id')])
    try:
        game = scoped_games(user).select_related('event').get(id=request.query_params.get('gameId'))
    except (ValueError, TypeError, OverflowError, scoped_games(user).model.DoesNotExist):
        return not_found()
    data = request.data if isinstance(request.data, dict) else {}
    link = GameCrew.objects.filter(game=game).first()
    crew = link.crew if link else None
    pins = old_pins = link.pins if link else []
    if 'crewId' in data:
        if data['crewId'] is None:
            crew = None
        else:
            crew_id = data['crewId'] if isinstance(data['crewId'], int) and not isinstance(data['crewId'], bool) else -1
            crew = scoped_event_crews(user).filter(pk=crew_id, event_id=game.event_id).first()
            if crew is None:
                return Response({'crewId': 'Not found in this event'}, status=status.HTTP_400_BAD_REQUEST)
    if 'pins' in data:
        pins, error = valid_pins(data['pins'], game.event)
        if error:
            return Response({'pins': error}, status=status.HTTP_400_BAD_REQUEST)
    before = link.crew if link else None
    changes = {**({'crew': crew} if 'crewId' in data else {}), **({'pins': pins} if 'pins' in data else {})}  # what was not sent is not written back
    link, _ = GameCrew.objects.update_or_create(game=game, defaults=changes)
    if 'pins' in data and pins != old_pins:
        log_event_change(game.event, user, f'changed the pins of {game_label(game)}')
    if crew != before:
        log_event_change(game.event, user, f'put {game_label(game)} in crew {crew.name}' if crew else f'took {game_label(game)} out of its crew')
    return Response(game_crew_data(link))


MAX_CREWS = 10


def clean_heads(heads):
    """{crew number: {HR/HNSO: official id}}, with everything of another shape left out."""
    cleaned = {}
    for number, picks in (heads.items() if isinstance(heads, dict) else []):
        if isinstance(picks, dict):
            cleaned[str(number)] = {position: official_id for position, official_id in picks.items()
                                    if position in HEAD_POSITIONS and isinstance(official_id, int) and not isinstance(official_id, bool)}
    return cleaned


def flag(params, name):
    return params.get(name) in ('1', 'true')


def proposal_options(request):
    """(event, options) from the query/body, or an error response."""
    source = request.query_params if request.method == 'GET' else request.data
    try:
        event = scoped_events(request.user).get(id=source.get('eventId'))
    except (ValueError, TypeError, OverflowError, scoped_events(request.user).model.DoesNotExist):
        return None, not_found()
    game_ids = None
    if request.method == 'GET' and source.get('gameId') is not None:
        game_ids = {int_param(source, 'gameId')}
    flags = (lambda name: flag(source, name)) if request.method == 'GET' else (lambda name: source.get(name) in (True, 1, '1', 'true'))
    options = {'replace': flags('replace'), 'assign_crews': flags('assignCrews'), 'game_ids': game_ids}
    def number(name):
        value = source.get(name)
        return None if value is None else int(value) if isinstance(value, int) and not isinstance(value, bool) else int_param({name: str(value)}, name)

    count = number('crews')
    if count:
        if not 1 <= count <= MAX_CREWS:
            return None, Response({'crews': f'Between 1 and {MAX_CREWS} crews'}, status=status.HTTP_400_BAD_REQUEST)
        heads = source.get('heads')
        try:
            heads = json.loads(heads) if isinstance(heads, str) else heads
        except ValueError:
            heads = None
        extra = number('extra') or 0
        options.update({'crews': count, 'share': flags('share'), 'extra': min(max(extra, 0), 5), 'heads': clean_heads(heads)})
    return (event, options), None


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def crew_proposal(request):
    """A suggestion for the crews of the event's games, made from their event crew (see proposal.py). Nothing is saved.

    `?eventId=`, optional `gameId=` (one game), `replace=1` (also suggest places that are filled already) and `assignCrews=1` (suggest a
    crew for games without one). With `crews=N` the members of N crews are suggested from the applications too (`share=1` lets officials
    sit in several crews, `extra=` more people per position than a game has places, `heads` a JSON {crew number: {HR: id, HNSO: id}}).
    Answers {crews: [...], games: [...]}.
    """
    if not can(request.user, Scope.PLANNING_READ):
        return forbidden()
    found, error = proposal_options(request)
    if error:
        return error
    return Response(build_proposal(found[0], **found[1]))


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def crew_proposal_accept(request):
    """Accept the proposal in bulk or per game or place. The proposal is worked out again here and each accepted change goes through the
    normal crew history (so it can be undone).

    Body: {eventId, replace?, assignCrews?} plus either `gameIds: [...]` (every place of those games) or `items: [{gameId, position, slot,
    officialId}]` (those places, only if the proposal still says the same). Answers {applied, skipped: [{gameId, position, slot, reason}]}.
    """
    user = request.user
    if not can(user, Scope.PLANNING_WRITE):
        return forbidden()
    data = request.data if isinstance(request.data, dict) else {}
    ids = data.get('gameIds')
    items = data.get('items')
    if (ids is None) == (items is None) or not isinstance(ids if ids is not None else items, list):
        return Response({'error': 'Send either gameIds or items'}, status=status.HTTP_400_BAD_REQUEST)
    found, error = proposal_options(request)
    if error:
        return error
    event, options = found
    wanted_games = ids if ids is not None else [i.get('gameId') for i in items if isinstance(i, dict)]
    options['game_ids'] = {g for g in wanted_games if isinstance(g, int) and not isinstance(g, bool)}  # anything else (also lists or objects) is ignored
    built = build_proposal(event, **options)
    proposal = {p['gameId']: p for p in built['games']}
    used = {item['crewId'] for game_id, item in proposal.items() if game_id in options['game_ids']}
    with transaction.atomic():  # the crews and the places go in together: a failure undoes both
        new_ids = save_lineup(event, built['crews'], user, used)
        for item in proposal.values():
            item['crewId'] = new_ids.get(item['crewId'], item['crewId'])
        wanted = None if ids is not None else {(i.get('gameId'), i.get('position'), i.get('slot')): i.get('officialId')
                                                for i in items if isinstance(i, dict) and all(isinstance(i.get(k), (str, int, type(None))) for k in ('gameId', 'position', 'slot'))}
        applied, skipped = 0, []
        games = {g.id: g for g in scoped_games(user).filter(id__in=options['game_ids'])}
        for game_id in sorted(options['game_ids']):
            item = proposal.get(game_id)
            if item is None:
                skipped.append({'gameId': game_id, 'position': None, 'slot': None, 'reason': 'This game has no crew with a proposal'})
                continue
            game = games[game_id]
            with transaction.atomic():
                applied += accept_game(game, item, event, user, wanted, skipped)
        for key in (wanted or {}):
            if not any(s['gameId'] == key[0] and s['position'] == key[1] and s['slot'] == key[2] for s in skipped) and key[0] in proposal and not any(
                    (p['position'], p['slot']) == key[1:] for p in proposal[key[0]]['places']):
                skipped.append({'gameId': key[0], 'position': key[1], 'slot': key[2], 'reason': 'This place is no longer in the proposal'})
        return Response({'applied': applied, 'skipped': skipped})


def save_lineup(event, lineup, user, used):
    """Saves the proposed crews that the accepted games use and their members: new crews are created, members that are not there yet are
    added. Members that the lineup no longer has (a rebuild, or other heads) are removed. Returns {proposed crew id: saved crew id}."""
    new_ids = {}
    for item in lineup:
        if item['crewId'] not in used:
            continue
        crew = EventCrew.objects.filter(pk=item['crewId'], event=event).first() if item['crewId'] > 0 else None
        if crew is None:
            crew = EventCrew.objects.create(event=event, name=item['crewName'], sort_order=EventCrew.objects.filter(event=event).count())
            log_event_change(event, user, f'added crew {crew.name}')
        new_ids[item['crewId']] = crew.id
        keep = {(m['officialId'], m['position']) for m in item['members']}
        for member in EventCrewMember.objects.filter(crew=crew, official__isnull=False):
            if (member.official_id, member.position) not in keep:
                log_event_change(event, user, f'removed {member.official_name} as {member.position} from crew {crew.name}')
                member.delete()
        have = set(EventCrewMember.objects.filter(crew=crew).values_list('official_id', 'position'))
        for m in item['members']:
            if (m['officialId'], m['position']) in have:
                continue
            official = Official.objects.filter(pk=m['officialId'], event=event).first()
            if official is None:
                continue
            EventCrewMember.objects.create(crew=crew, official=official, official_name=official.derby_name, pronouns=official.pronouns, position=m['position'])
            log_event_change(event, user, f'added {official.derby_name} as {m["position"]} in crew {crew.name}')
    return new_ids


def accept_game(game, item, event, user, wanted, skipped):
    """Apply the wanted places of one game (all of them when `wanted` is None) and its suggested crew; returns how many places were set."""
    game_id, applied = game.id, 0
    if item['crewSuggested'] and (wanted is None or any(key[0] == game_id for key in wanted)):
        GameCrew.objects.update_or_create(game=game, defaults={'crew_id': item['crewId']})
        log_event_change(event, user, f'put {game_label(game)} in crew {item["crewName"]}')
    todo = []
    for place in item['places']:
        key = (game_id, place['position'], place['slot'])
        if wanted is not None and key not in wanted:
            continue
        if wanted is not None and wanted[key] != place['officialId']:
            skipped.append({'gameId': game_id, 'position': place['position'], 'slot': place['slot'], 'reason': 'The proposal changed, look again'})
            continue
        todo.append(place)
    freed = free_moving_officials(game, todo)
    for place in todo:
        reason = apply_place(game, user, place)
        if reason:
            skipped.append({'gameId': game_id, 'position': place['position'], 'slot': place['slot'], 'reason': reason})
        else:
            applied += 1
    for entry_id, official_id in freed.items():  # a place that was skipped keeps its official
        CrewAssignment.objects.filter(pk=entry_id, official__isnull=True).update(official_id=official_id)
    return applied


def free_moving_officials(game, places):
    """Officials who swap places within one position (A/B/C becomes B/A/C) would clash with themselves, as an official can hold a position
    once per game. So that each change can go through on its own, the places that are about to get someone else are emptied first (inside
    the game's transaction). Returns {entry id: official id} to put back where the place ends up not being changed."""
    entries = {(e.position, e.slot): e for e in CrewAssignment.objects.filter(game=game, official__isnull=False)}
    changing = {(p['position'], p['slot']) for p in places if (p['position'], p['slot']) in entries and entries[(p['position'], p['slot'])].official_id != p['officialId']}
    wanted = {p['officialId'] for p in places if (p['position'], p['slot']) in changing}
    freed = {}
    for key in changing:
        entry = entries[key]
        if entry.official_id in wanted:  # someone else is moving into the place after this official
            freed[entry.pk] = entry.official_id
            CrewAssignment.objects.filter(pk=entry.pk).update(official=None)
    return freed


def apply_place(game, user, place):
    """Put the proposed official in the place through the normal history. Returns why it was not done, or None."""
    official = scoped_officials(user).filter(pk=place['officialId'], event_id=game.event_id).first()
    if official is None:
        return 'The official is no longer in this event'
    try:
        with transaction.atomic():
            existing = place['current']
            if existing is None:
                entry = CrewAssignment.objects.create(
                    game=game, position=place['position'], slot=place['slot'], official=official, official_name=official.derby_name,
                    pronouns=official.pronouns, updated_by_name=actor_name(user))
                log_change(game, user, f'added {entry.official_name} as {entry.position} {entry.slot}', CrewChange.ADD, None, snapshot(entry), entry)
                return None
            entry = CrewAssignment.objects.get(pk=existing['id'])
            before_snapshot = snapshot(entry)
            if not CrewAssignment.objects.filter(pk=entry.pk, version=existing['version']).update(
                    official=official, official_name=official.derby_name, pronouns=official.pronouns, version=F('version') + 1,
                    updated_by_name=actor_name(user), updated_at=timezone.now()):
                return 'This place was changed meanwhile'
            entry.refresh_from_db()
            log_change(game, user, f'changed {before_snapshot["officialName"] or "someone"} to {entry.official_name} as {entry.position} {entry.slot}',
                       CrewChange.CHANGE, before_snapshot, snapshot(entry), entry)
            return None
    except (IntegrityError, CrewAssignment.DoesNotExist):
        return 'This place was just changed by someone else'
