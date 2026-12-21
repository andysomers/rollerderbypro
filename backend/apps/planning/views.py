"""
Planning views: events, planned games, charters, charter skaters and rosters.

Same conventions as the stats app: query parameters (`?id=`, `?eventId=`), scopes from the user's roles,
everything limited to the active tenant.
"""
from django.db import IntegrityError, transaction
from django.db.models import F
from django.utils import timezone
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from apps.stats.views import scoped_skaters, scoped_teams
from apps.users.scopes import Scope, get_scopes_for_user

from . import importer, sheets
from .purge import purge_if_due
from .models import Charter, CharterSkater, CrewAssignment, CrewChange, Event, Official, OfficialApplication, PlannedGame, RosterEntry
from .positions import POSITIONS, SLOTS
from .serializers import (
    CharterSerializer, CharterSkaterSerializer, CrewAssignmentSerializer, EventSerializer, OfficialApplicationSerializer,
    OfficialSerializer, PlannedGameSerializer,
)


def can(user, scope):
    return scope in get_scopes_for_user(user)


def forbidden():
    return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)


def not_found():
    return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)


def scoped_events(user):
    """Events of the user's active tenant."""
    if not user.current_tenant_id:
        return Event.objects.none()
    return Event.objects.filter(tenant_id=user.current_tenant_id)


def scoped_games(user):
    return PlannedGame.objects.filter(event__in=scoped_events(user))


def scoped_charters(user):
    return Charter.objects.filter(event__in=scoped_events(user))


def scoped_charter_skaters(user):
    return CharterSkater.objects.filter(charter__in=scoped_charters(user))


def scoped_officials(user):
    if not user.current_tenant_id:
        return Official.objects.none()
    return Official.objects.filter(tenant_id=user.current_tenant_id)


def scoped_applications(user):
    return OfficialApplication.objects.filter(event__in=scoped_events(user))


def scoped_crew(user):
    return CrewAssignment.objects.filter(game__in=scoped_games(user))


def check_in_scope(serializer, user):
    """Related ids in a payload must point at the active tenant's own records."""
    data = serializer.validated_data
    checks = [
        ('event', 'eventId', scoped_events(user)), ('charter', 'charterId', scoped_charters(user)),
        ('home_charter', 'homeCharterId', scoped_charters(user)), ('away_charter', 'awayCharterId', scoped_charters(user)),
        ('team', 'teamId', scoped_teams(user)), ('home_team', 'homeTeamId', scoped_teams(user)),
        ('away_team', 'awayTeamId', scoped_teams(user)), ('skater', 'skaterId', scoped_skaters(user)),
        ('official', 'officialId', scoped_officials(user)), ('game', 'gameId', scoped_games(user)),
    ]
    for field, api_name, qs in checks:
        value = data.get(field)
        if value is not None and not qs.filter(pk=value.pk).exists():
            return Response({api_name: 'Not found in the active tenant'}, status=status.HTTP_400_BAD_REQUEST)
    return None


SCOPED_IDS = [
    ('eventId', scoped_events), ('charterId', scoped_charters), ('homeCharterId', scoped_charters), ('awayCharterId', scoped_charters),
    ('officialId', scoped_officials), ('gameId', scoped_games),
    ('teamId', scoped_teams), ('homeTeamId', scoped_teams), ('awayTeamId', scoped_teams), ('skaterId', scoped_skaters),
]


def foreign_id_error(data, user):
    """Ids from another league are refused before any validation can reveal something about them."""
    if not isinstance(data, dict):
        return None
    for api_name, scope in SCOPED_IDS:
        value = data.get(api_name)
        if value is None or isinstance(value, bool) or not isinstance(value, int):
            continue
        if not scope(user).filter(pk=value).exists():
            return Response({api_name: 'Not found in the active tenant'}, status=status.HTTP_400_BAD_REQUEST)
    return None


def crud(request, model_qs, serializer_class, list_filter=None, on_create=None, on_update=None):
    """Shared GET / POST / PUT / DELETE for one resource."""
    user = request.user
    write = request.method in ('POST', 'PUT', 'DELETE')
    if not can(user, Scope.PLANNING_WRITE if write else Scope.PLANNING_READ):
        return forbidden()
    object_id = request.query_params.get('id')

    if request.method == 'GET':
        if object_id:
            try:
                return Response(serializer_class(model_qs.get(id=object_id)).data)
            except (model_qs.model.DoesNotExist, ValueError, OverflowError):
                return not_found()
        qs = list_filter(model_qs, request.query_params) if list_filter else model_qs
        return Response(serializer_class(qs, many=True).data)

    if request.method in ('POST', 'PUT'):
        error = foreign_id_error(request.data, user)
        if error:
            return error

    if request.method == 'POST':
        serializer = serializer_class(data=request.data, context={'tenant_id': user.current_tenant_id})
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        error = check_in_scope(serializer, user)
        if error:
            return error
        extra = on_create(user, serializer) if on_create else {}
        return Response(serializer_class(serializer.save(**extra)).data, status=status.HTTP_201_CREATED)

    if not object_id:
        return Response({'error': 'id parameter required'}, status=status.HTTP_400_BAD_REQUEST)
    try:
        instance = model_qs.get(id=object_id)
    except (model_qs.model.DoesNotExist, ValueError, OverflowError):
        return not_found()

    if request.method == 'PUT':
        serializer = serializer_class(instance, data=request.data, partial=True, context={'tenant_id': user.current_tenant_id})
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        error = check_in_scope(serializer, user)
        if error:
            return error
        extra = on_update(instance, serializer) if on_update else {}
        return Response(serializer_class(serializer.save(**extra)).data)

    instance.delete()
    return Response(status=status.HTTP_204_NO_CONTENT)


def int_param(params, name):
    """An optional integer query parameter; anything else matches nothing."""
    value = params.get(name)
    if value is None:
        return None
    return int(value) if value.isascii() and value.isdigit() else -1


def by_event(qs, params):
    event_id = int_param(params, 'eventId')
    return qs if event_id is None else qs.filter(event_id=event_id)


@api_view(['GET', 'POST', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def events(request):
    if request.method == 'GET':
        purge_if_due()  # personal data of past events is removed even where the command is not scheduled
    if request.method == 'POST' and not request.user.current_tenant_id:
        return Response({'error': 'No active league'}, status=status.HTTP_400_BAD_REQUEST)
    return crud(request, scoped_events(request.user), EventSerializer, on_create=lambda user, serializer: {'tenant_id': user.current_tenant_id})


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def event_actions(request):
    if not can(request.user, Scope.PLANNING_READ):
        return forbidden()
    return Response(['edit', 'delete'] if can(request.user, Scope.PLANNING_WRITE) else [])


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def positions(request):
    if not can(request.user, Scope.PLANNING_READ):
        return forbidden()
    return Response([{'code': code, 'name': name, 'kind': kind} for code, name, kind in POSITIONS])


@api_view(['GET', 'POST', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def officials(request):
    def on_update(instance, serializer):
        # Fields changed by hand are protected from later sheet imports.
        data = serializer.validated_data
        fields = {f for f in ('derby_name', 'pronouns', 'league_name', 'cv_url') if f in data and data[f] != getattr(instance, f)}
        return {'manual_fields': sorted(set(instance.manual_fields) | fields)}

    return crud(
        request, scoped_officials(request.user), OfficialSerializer,
        on_create=lambda user, serializer: {'tenant_id': user.current_tenant_id}, on_update=on_update)


@api_view(['GET', 'POST', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def applications(request):
    return crud(request, scoped_applications(request.user), OfficialApplicationSerializer, list_filter=by_event)


def actor_name(user):
    return (user.display_name or user.username)[:150]


def log_change(game, user, text):
    CrewChange.objects.create(game=game, by_name=actor_name(user), text=text[:300])


def crew_conflict(message, current=None):
    data = CrewAssignmentSerializer(current).data if current is not None else None
    return Response({'error': 'conflict', 'message': message, 'current': data}, status=status.HTTP_409_CONFLICT)


def describe_entry(entry):
    return f'{entry.official_name or "someone"} as {entry.position} {entry.slot}'


@api_view(['GET', 'POST', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def crew(request):
    """Crew places of a game. Several crew heads edit at once, so entries are changed one at a time:

    - a place (`position` + `slot`) can only be filled once (database constraint; a clash answers 409);
    - POST picks the lowest free place of the position unless a `slot` is sent;
    - PUT needs the `version` the client saw; if someone changed the entry meanwhile the answer is 409 with the current entry;
    - DELETE may carry `?version=` with the same meaning.
    """
    user = request.user
    write = request.method != 'GET'
    if not can(user, Scope.PLANNING_WRITE if write else Scope.PLANNING_READ):
        return forbidden()
    entries = scoped_crew(user)
    object_id = request.query_params.get('id')

    if request.method == 'GET':
        if object_id:
            try:
                return Response(CrewAssignmentSerializer(entries.get(id=object_id)).data)
            except (CrewAssignment.DoesNotExist, ValueError, OverflowError):
                return not_found()
        game_id = int_param(request.query_params, 'gameId')
        return Response(CrewAssignmentSerializer(entries if game_id is None else entries.filter(game_id=game_id), many=True).data)

    if request.method == 'POST':
        error = foreign_id_error(request.data, user)
        if error:
            return error
        serializer = CrewAssignmentSerializer(data=request.data)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        error = check_in_scope(serializer, user)
        if error:
            return error
        data = serializer.validated_data
        game, position = data['game'], data['position']
        try:
            with transaction.atomic():
                taken = set(CrewAssignment.objects.filter(game=game, position=position).values_list('slot', flat=True))
                slot = data.get('slot') or next((n for n in range(1, SLOTS[position] + 1) if n not in taken), None)
                if slot is None:
                    return Response({'position': f'All {SLOTS[position]} place(s) for {position} are filled'}, status=status.HTTP_400_BAD_REQUEST)
                if slot in taken:
                    return crew_conflict(f'{position} {slot} was just filled by someone else.')
                entry = serializer.save(slot=slot, updated_by_name=actor_name(user))
                log_change(game, user, f'added {describe_entry(entry)}')
        except IntegrityError:
            return crew_conflict(f'{position} was just changed by someone else. Reload and try again.')
        return Response(CrewAssignmentSerializer(entry).data, status=status.HTTP_201_CREATED)

    if not object_id:
        return Response({'error': 'id parameter required'}, status=status.HTTP_400_BAD_REQUEST)
    try:
        entry = entries.get(id=object_id)
    except (CrewAssignment.DoesNotExist, ValueError, OverflowError):
        return not_found()

    if request.method == 'PUT':
        version = request.data.get('version') if isinstance(request.data, dict) else None
        if not isinstance(version, int) or isinstance(version, bool):
            return Response({'version': 'Send the version of the entry you are changing'}, status=status.HTTP_400_BAD_REQUEST)
        error = foreign_id_error(request.data, user)
        if error:
            return error
        serializer = CrewAssignmentSerializer(entry, data=request.data, partial=True)
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        error = check_in_scope(serializer, user)
        if error:
            return error
        before = describe_entry(entry)
        try:
            with transaction.atomic():
                bumped = CrewAssignment.objects.filter(pk=entry.pk, version=version).update(
                    version=F('version') + 1, updated_by_name=actor_name(user), updated_at=timezone.now())
                if not bumped:
                    current = CrewAssignment.objects.filter(pk=entry.pk).first()
                    who = f' by {current.updated_by_name}' if current and current.updated_by_name else ''
                    return crew_conflict(f'This entry was changed{who} while you were editing. Your change was not saved.', current)
                entry.refresh_from_db()
                extra = {}
                new_position = serializer.validated_data.get('position', entry.position)
                if new_position != entry.position and 'slot' not in serializer.validated_data:
                    # Moving to another position takes its lowest free place.
                    taken = set(CrewAssignment.objects.filter(game=entry.game, position=new_position).values_list('slot', flat=True))
                    free = next((n for n in range(1, SLOTS[new_position] + 1) if n not in taken), None)
                    if free is None:
                        transaction.set_rollback(True)
                        return Response({'position': f'All {SLOTS[new_position]} place(s) for {new_position} are filled'}, status=status.HTTP_400_BAD_REQUEST)
                    extra['slot'] = free
                entry = serializer.save(**extra)
                log_change(entry.game, user, f'changed {before} to {describe_entry(entry)}')
        except IntegrityError:
            return crew_conflict('That place was just filled by someone else.', CrewAssignment.objects.filter(pk=entry.pk).first())
        return Response(CrewAssignmentSerializer(entry).data)

    version = request.query_params.get('version')
    with transaction.atomic():
        if version is not None and not (version.isascii() and version.isdigit()):
            return Response({'version': 'The version must be a number'}, status=status.HTTP_400_BAD_REQUEST)
        # The version is checked by the delete itself, so an edit that lands in between cannot be removed unseen.
        matching = CrewAssignment.objects.filter(pk=entry.pk)
        if version is not None:
            matching = matching.filter(version=int(version))
        if not matching.delete()[0]:
            current = CrewAssignment.objects.filter(pk=entry.pk).first()
            who = f' by {current.updated_by_name}' if current and current.updated_by_name else ''
            return crew_conflict(f'This entry was changed{who} while you were looking at it. It was not removed.', current)
        log_change(entry.game, user, f'removed {describe_entry(entry)}')
    return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def crew_changes(request):
    """The latest changes to a game's crew (newest 50), or with `after` the next 50 after that change id (oldest first)."""
    if not can(request.user, Scope.PLANNING_READ):
        return forbidden()
    game_id = int_param(request.query_params, 'gameId')
    changes = CrewChange.objects.filter(game__in=scoped_games(request.user))
    if game_id is not None:
        changes = changes.filter(game_id=game_id)
    after = int_param(request.query_params, 'after')
    if after is not None:
        changes = changes.filter(id__gt=after)
    if after is not None:
        rows = list(changes.order_by('id')[:50])  # the oldest ones after the client's last change: a long gap is caught up over several polls
    else:
        rows = list(changes.order_by('-id')[:50])[::-1]
    return Response([{'id': c.id, 'by': c.by_name, 'text': c.text, 'at': c.at} for c in rows])


@api_view(['GET', 'POST', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def games(request):
    return crud(request, scoped_games(request.user), PlannedGameSerializer, list_filter=by_event)


@api_view(['GET', 'POST', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def charters(request):
    return crud(request, scoped_charters(request.user).prefetch_related('skaters'), CharterSerializer, list_filter=by_event)


@api_view(['GET', 'POST', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def charter_skaters(request):
    def by_charter(qs, params):
        charter_id = int_param(params, 'charterId')
        return qs if charter_id is None else qs.filter(charter_id=charter_id)
    return crud(request, scoped_charter_skaters(request.user), CharterSkaterSerializer, list_filter=by_charter)


@api_view(['GET', 'PUT'])
@permission_classes([IsAuthenticated])
def rosters(request):
    """The roster of one game: the charter skaters playing for each side.

    GET returns {'home': [charterSkaterId, ...], 'away': [...]}; PUT replaces both lists.
    """
    user = request.user
    if not can(user, Scope.PLANNING_WRITE if request.method == 'PUT' else Scope.PLANNING_READ):
        return forbidden()
    try:
        game = scoped_games(user).get(id=request.query_params.get('gameId'))
    except (PlannedGame.DoesNotExist, ValueError, TypeError, OverflowError):
        return not_found()

    if request.method == 'PUT':
        if not isinstance(request.data, dict):
            return Response({'error': 'Expected an object with home and/or away lists'}, status=status.HTTP_400_BAD_REQUEST)
        charters = {'home': game.home_charter_id, 'away': game.away_charter_id}
        wanted = {}
        for side, charter_id in charters.items():
            if side not in request.data:
                continue  # a side that is not sent keeps its roster
            ids = request.data[side]
            if not isinstance(ids, list) or not all(isinstance(i, int) and not isinstance(i, bool) for i in ids):
                return Response({side: 'Must be a list of charter skater ids'}, status=status.HTTP_400_BAD_REQUEST)
            ids = list(dict.fromkeys(ids))
            found = set(CharterSkater.objects.filter(id__in=ids, charter_id=charter_id).values_list('id', flat=True)) if charter_id else set()
            if found != set(ids):
                return Response({side: f'Skaters must be on the {side} charter of this game'}, status=status.HTTP_400_BAD_REQUEST)
            wanted[side] = ids
        with transaction.atomic():
            game.roster.filter(side__in=wanted).delete()
            RosterEntry.objects.bulk_create(
                RosterEntry(game=game, side=side, charter_skater_id=cs_id) for side, ids in wanted.items() for cs_id in ids)

    return Response({side: list(game.roster.filter(side=side).values_list('charter_skater_id', flat=True)) for side in ('home', 'away')})


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def import_sheet(request, kind):
    """Import officials (`kind` = officials), charters (`kind` = rosters) or a game with both charters and its roster (`kind` = igrf) from the event's public master sheet.

    Body: {'eventId', 'sheetUrl' (required on every import, it is not stored), 'tab' (optional)}. A sheet that can't be read or recognised
    answers 200 with status 'needs-review' and a message; nothing is changed then.
    """
    user = request.user
    if kind not in ('officials', 'rosters', 'igrf'):
        return not_found()
    if not can(user, Scope.PLANNING_WRITE):
        return forbidden()
    if not isinstance(request.data, dict):
        return Response({'error': 'The body must be an object'}, status=status.HTTP_400_BAD_REQUEST)
    event_id = request.data.get('eventId')
    try:
        event = scoped_events(user).get(id=event_id)
    except (Event.DoesNotExist, ValueError, TypeError, OverflowError):
        return not_found()
    url, tab = request.data.get('sheetUrl') or '', request.data.get('tab') or ''
    if not isinstance(url, str) or not isinstance(tab, str):
        return Response({'error': 'sheetUrl and tab must be text'}, status=status.HTTP_400_BAD_REQUEST)
    url, tab = url.strip(), tab.strip() or None
    apply_for = request.data.get('applyFor') or []
    if not isinstance(apply_for, list) or not all(isinstance(i, int) and not isinstance(i, bool) for i in apply_for):
        return Response({'error': 'applyFor must be a list of application ids'}, status=status.HTTP_400_BAD_REQUEST)
    try:
        sheet_id = sheets.sheet_id_from_url(url)
        tabs = sheets.fetch_tabs(sheet_id)
        if kind == 'officials':
            name, gid = sheets.pick_tab(tabs, tab, words=['official', 'response'])
            parsed, warnings = sheets.parse_officials(sheets.fetch_rows(sheet_id, gid))
        elif kind == 'igrf':
            name, gid = sheets.pick_tab(tabs, tab, words=['igrf'])
            parsed, warnings = sheets.parse_igrf(*sheets.fetch_igrf(sheet_id, gid))
        else:
            name, gid = sheets.pick_tab(tabs, tab, words=['roster'])
            parsed, warnings = sheets.parse_rosters(sheets.fetch_rows(sheet_id, gid))
    except sheets.SheetProblem as problem:
        return Response({'status': 'needs-review', 'message': str(problem)})

    try:
        if kind == 'officials':
            summary = importer.import_officials(user.current_tenant, event, parsed, apply_for)
        elif kind == 'igrf':
            zone = request.data.get('timeZone')
            summary = importer.import_igrf(event, parsed, zone if isinstance(zone, str) else 'UTC')
        else:
            summary = importer.import_rosters(event, parsed)
    except sheets.SheetProblem as problem:
        return Response({'status': 'needs-review', 'message': str(problem)})
    return Response({'status': 'ok', 'tab': name, 'warnings': warnings, **summary})


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def import_preview(request):
    """What the event's public sheet holds that can be imported: one line per recognised tab, nothing is written.

    Body: {'eventId' (optional, for an existing event; the link is never stored), 'sheetUrl'}. Each item: {tab, kind (officials|rosters|igrf), summary, warnings}; 'proposal' is the venue and dates the IGRF tabs suggest for an event.
    """
    user = request.user
    if not can(user, Scope.PLANNING_WRITE):
        return forbidden()
    if not isinstance(request.data, dict):
        return Response({'error': 'The body must be an object'}, status=status.HTTP_400_BAD_REQUEST)
    event_id = request.data.get('eventId')
    if event_id is not None:
        try:
            scoped_events(user).get(id=event_id)
        except (Event.DoesNotExist, ValueError, TypeError, OverflowError):
            return not_found()
    url = request.data.get('sheetUrl') or ''
    if not isinstance(url, str):
        return Response({'error': 'sheetUrl must be text'}, status=status.HTTP_400_BAD_REQUEST)
    try:
        sheet_id = sheets.sheet_id_from_url(url.strip())
        facts = {}
        items = importer.preview_tabs(user.current_tenant, sheet_id, facts)
    except sheets.SheetProblem as problem:
        return Response({'status': 'needs-review', 'message': str(problem)})
    if not items:
        return Response({'status': 'needs-review', 'message': 'No tab with officials, team rosters or an IGRF was recognised in this sheet.'})
    proposal, warnings = importer.propose_event(facts)
    return Response({'status': 'ok', 'items': items, 'proposal': proposal, 'warnings': warnings})
