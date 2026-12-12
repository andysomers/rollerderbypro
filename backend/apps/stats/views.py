"""
Views for stats module.

Implements CRUD operations for League, Team, Skater, Game, TeamLine, and Jam,
and StatsBook uploads.
Uses query parameters for filtering.
"""
import uuid

from django.db import transaction
from django.db.models import Sum
from django.db.models.functions import Coalesce
from django.utils.dateparse import parse_datetime
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from apps.users.models import Tenant
from rest_framework.permissions import IsAuthenticated
from apps.users.scopes import Scope, get_scopes_for_user

from .models import League, Team, Skater, TeamColor, Game, TeamLine, Jam, StatsBook
from .serializers import (
    LeagueSerializer, TeamSerializer, SkaterSerializer, TeamColorSerializer,
    GameSerializer, TeamLineSerializer, JamSerializer, StatsBookSerializer
)
from .statsbook_import import SidesUnclearError, import_statsbook
from .statsbook_jams import serialize_jams
from .statsbook_parser import AWAY, HOME, MAX_FILE_SIZE, StatsBookError, parse_statsbook


def has_scope(user, scope):
    """Check if user has a specific scope."""
    return scope in get_scopes_for_user(user)


def scoped_games(user):
    """Games visible in the user's active tenant."""
    if not user.current_tenant_id:
        return Game.objects.none()
    return Game.objects.filter(tenants__id=user.current_tenant_id).distinct()


def scoped_leagues(user):
    """Leagues in the user's active tenant (stats catalogues are per tenant)."""
    if not user.current_tenant_id:
        return League.objects.none()
    return League.objects.filter(owner_id=user.current_tenant_id)


def scoped_teams(user):
    return Team.objects.filter(league__in=scoped_leagues(user))


def scoped_skaters(user):
    return Skater.objects.filter(team__in=scoped_teams(user))


def scoped_lines(user):
    return TeamLine.objects.filter(team__in=scoped_teams(user))


def validate_home_marker(user, serializer):
    """The home-league marker can only point at the owning (active) tenant."""
    tenant = serializer.validated_data.get('tenant')
    if tenant is not None and tenant.id != user.current_tenant_id:
        return Response({'tenantId': 'Only the active tenant can be marked'}, status=status.HTTP_400_BAD_REQUEST)
    return None


def validate_in_scope(serializer, field, scoped_qs, api_name):
    """Related ids in a payload must point at records in the active tenant."""
    value = serializer.validated_data.get(field)
    if value is not None and not scoped_qs.filter(pk=value.pk).exists():
        return Response({api_name: 'Not found in the active tenant'}, status=status.HTTP_400_BAD_REQUEST)
    return None


def validate_game_teams(user, serializer, game=None):
    """New or changed game teams must come from the active tenant's catalogue.

    A game shared with other tenants keeps its teams when they edit other fields.
    """
    for field, api_name in (('team_1', 'teamId1'), ('team_2', 'teamId2')):
        team = serializer.validated_data.get(field)
        if team is None or (game is not None and getattr(game, f'{field}_id') == team.id):
            continue
        if not scoped_teams(user).filter(pk=team.pk).exists():
            return Response({api_name: 'Not found in the active tenant'}, status=status.HTTP_400_BAD_REQUEST)
    return None


def parse_and_validate_tenant_ids(user, tenant_ids):
    """Validate tenantIds payload and actor permissions."""
    if tenant_ids is None:
        return None, None

    if not isinstance(tenant_ids, list):
        return None, Response({'tenantIds': 'tenantIds must be a list of ids'}, status=status.HTTP_400_BAD_REQUEST)

    if len(tenant_ids) == 0:
        return None, Response({'tenantIds': 'At least one tenant must be provided'}, status=status.HTTP_400_BAD_REQUEST)

    normalized_ids = []
    for tenant_id in tenant_ids:
        try:
            normalized_ids.append(int(tenant_id))
        except (TypeError, ValueError, OverflowError):
            return None, Response({'tenantIds': 'tenantIds must contain valid tenant ids'}, status=status.HTTP_400_BAD_REQUEST)

    normalized_ids = list(dict.fromkeys(normalized_ids))
    existing_ids = set(Tenant.objects.filter(id__in=normalized_ids).values_list('id', flat=True))
    if len(existing_ids) != len(normalized_ids):
        return None, Response({'tenantIds': 'One or more tenant ids are invalid'}, status=status.HTTP_400_BAD_REQUEST)

    if not user.is_administrator:
        allowed_ids = set(user.tenants.values_list('id', flat=True))
        if not set(normalized_ids).issubset(allowed_ids):
            return None, Response(
                {'tenantIds': 'You can only assign tenants you belong to'},
                status=status.HTTP_400_BAD_REQUEST,
            )

    return normalized_ids, None


def write_requires_current_tenant(user):
    """Block writes when the actor has no active tenant context."""
    if user.current_tenant_id:
        return None
    return Response({'error': 'Current tenant is required for write operations'}, status=status.HTTP_403_FORBIDDEN)


def recalculate_game_score(game_id):
    """Persist game score as the sum of all jam scores for that game."""
    totals = Jam.objects.filter(game_id=game_id).aggregate(
        total_score_1=Coalesce(Sum('team_1_score'), 0),
        total_score_2=Coalesce(Sum('team_2_score'), 0),
    )
    Game.objects.filter(id=game_id).update(
        score_1=totals['total_score_1'],
        score_2=totals['total_score_2'],
    )


def get_scoped_jam_from_request(request, scoped_qs):
    """Resolve a jam by id or by its legacy composite key."""
    jam_id = request.query_params.get('id')
    if jam_id:
        try:
            return scoped_qs.get(id=jam_id), None
        except Jam.DoesNotExist:
            return None, Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

    game_id = request.query_params.get('gameId')
    period = request.query_params.get('period')
    jam_number = request.query_params.get('jamNumber')
    if game_id or period or jam_number:
        if not all([game_id, period, jam_number]):
            return None, Response(
                {'error': 'gameId, period, and jamNumber parameters are required together'},
                status=status.HTTP_400_BAD_REQUEST,
            )
        try:
            return scoped_qs.get(game_id=game_id, period=period, jam_number=jam_number), None
        except Jam.DoesNotExist:
            return None, Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

    return None, Response({'error': 'id parameter required'}, status=status.HTTP_400_BAD_REQUEST)


def request_targets_specific_jam(request):
    """Check whether the query params identify one specific jam."""
    if request.query_params.get('id') is not None:
        return True

    return all(
        request.query_params.get(param) is not None
        for param in ['gameId', 'period', 'jamNumber']
    )


def get_scoped_jam_from_payload(payload, scoped_qs):
    """Resolve a jam from POST/PUT payload using id or composite key."""
    jam_id = payload.get('id')
    if jam_id:
        try:
            return scoped_qs.get(id=jam_id), None
        except Jam.DoesNotExist:
            return None, Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

    game_id = payload.get('gameId')
    period = payload.get('period')
    jam_number = payload.get('jamNumber')
    if game_id is None or period is None or jam_number is None:
        return None, None

    try:
        return scoped_qs.get(game_id=game_id, period=period, jam_number=jam_number), None
    except Jam.DoesNotExist:
        return None, None


# =============================================================================
# League Views
# =============================================================================

@api_view(['GET', 'POST', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def leagues(request):
    """Handle league CRUD operations."""
    if request.method == 'GET':
        if not has_scope(request.user, Scope.LEAGUES_READ):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        league_id = request.query_params.get('id')
        if league_id:
            try:
                league = scoped_leagues(request.user).get(id=league_id)
                return Response(LeagueSerializer(league).data)
            except League.DoesNotExist:
                return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)
        else:
            leagues_qs = scoped_leagues(request.user)
            return Response(LeagueSerializer(leagues_qs, many=True).data)

    elif request.method == 'POST':
        if not has_scope(request.user, Scope.LEAGUES_WRITE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        tenant_error = write_requires_current_tenant(request.user)
        if tenant_error:
            return tenant_error

        serializer = LeagueSerializer(data=request.data)
        if serializer.is_valid():
            error = validate_home_marker(request.user, serializer)
            if error:
                return error
            league = serializer.save(owner_id=request.user.current_tenant_id)
            return Response(LeagueSerializer(league).data, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    elif request.method == 'PUT':
        if not has_scope(request.user, Scope.LEAGUES_WRITE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        league_id = request.query_params.get('id')
        if not league_id:
            return Response({'error': 'id parameter required'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            league = scoped_leagues(request.user).get(id=league_id)
        except League.DoesNotExist:
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        serializer = LeagueSerializer(league, data=request.data, partial=True)
        if serializer.is_valid():
            error = validate_home_marker(request.user, serializer)
            if error:
                return error
            league = serializer.save()
            return Response(LeagueSerializer(league).data)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    elif request.method == 'DELETE':
        if not has_scope(request.user, Scope.LEAGUES_WRITE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        league_id = request.query_params.get('id')
        if not league_id:
            return Response({'error': 'id parameter required'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            league = scoped_leagues(request.user).get(id=league_id)
        except League.DoesNotExist:
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        # Can't delete if has teams
        if league.teams.exists():
            return Response({'error': 'Cannot delete league with teams'}, status=status.HTTP_403_FORBIDDEN)

        league.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def league_actions(request):
    """Get permitted actions for leagues."""
    if not has_scope(request.user, Scope.LEAGUES_READ):
        return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

    actions = []
    user_scopes = get_scopes_for_user(request.user)

    can_edit = Scope.LEAGUES_WRITE in user_scopes
    if can_edit:
        actions.append('edit')

    league_id = request.query_params.get('id')
    if league_id:
        try:
            league = scoped_leagues(request.user).get(id=league_id)
            # Can delete if can edit and no teams
            if can_edit and not league.teams.exists():
                actions.append('delete')
        except League.DoesNotExist:
            pass

    return Response(actions)


# =============================================================================
# Team Views
# =============================================================================

@api_view(['GET', 'POST', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def teams(request):
    """Handle team CRUD operations."""
    if request.method == 'GET':
        if not has_scope(request.user, Scope.TEAMS_READ):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        team_id = request.query_params.get('id')
        if team_id:
            try:
                team = scoped_teams(request.user).get(id=team_id)
                return Response(TeamSerializer(team).data)
            except Team.DoesNotExist:
                return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        # Filter by league
        league_id = request.query_params.get('leagueId')
        teams_qs = scoped_teams(request.user)
        if league_id:
            teams_qs = teams_qs.filter(league_id=league_id)

        return Response(TeamSerializer(teams_qs, many=True).data)

    elif request.method == 'POST':
        if not has_scope(request.user, Scope.TEAMS_WRITE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        serializer = TeamSerializer(data=request.data)
        if serializer.is_valid():
            error = validate_in_scope(serializer, 'league', scoped_leagues(request.user), 'leagueId')
            if error:
                return error
            team = serializer.save()
            return Response(TeamSerializer(team).data, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    elif request.method == 'PUT':
        if not has_scope(request.user, Scope.TEAMS_WRITE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        team_id = request.query_params.get('id')
        if not team_id:
            return Response({'error': 'id parameter required'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            team = scoped_teams(request.user).get(id=team_id)
        except Team.DoesNotExist:
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        serializer = TeamSerializer(team, data=request.data, partial=True)
        if serializer.is_valid():
            error = validate_in_scope(serializer, 'league', scoped_leagues(request.user), 'leagueId')
            if error:
                return error
            team = serializer.save()
            return Response(TeamSerializer(team).data)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    elif request.method == 'DELETE':
        if not has_scope(request.user, Scope.TEAMS_WRITE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        team_id = request.query_params.get('id')
        if not team_id:
            return Response({'error': 'id parameter required'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            team = scoped_teams(request.user).get(id=team_id)
        except Team.DoesNotExist:
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        # Can't delete if has skaters
        if team.skaters.exists():
            return Response({'error': 'Cannot delete team with skaters'}, status=status.HTTP_403_FORBIDDEN)

        team.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def team_actions(request):
    """Get permitted actions for teams."""
    if not has_scope(request.user, Scope.TEAMS_READ):
        return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

    actions = []
    user_scopes = get_scopes_for_user(request.user)

    can_edit = Scope.TEAMS_WRITE in user_scopes
    if can_edit:
        actions.append('edit')

    team_id = request.query_params.get('id')
    if team_id:
        try:
            team = scoped_teams(request.user).get(id=team_id)
            # Can delete if can edit and no skaters
            if can_edit and not team.skaters.exists():
                actions.append('delete')
        except Team.DoesNotExist:
            pass

    return Response(actions)


# =============================================================================
# Skater Views
# =============================================================================

@api_view(['GET', 'POST', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def skaters(request):
    """Handle skater CRUD operations."""
    if request.method == 'GET':
        if not has_scope(request.user, Scope.SKATERS_READ):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        skater_id = request.query_params.get('id')
        if skater_id:
            try:
                skater = scoped_skaters(request.user).get(id=skater_id)
                return Response(SkaterSerializer(skater).data)
            except Skater.DoesNotExist:
                return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        # Filter by team
        team_id = request.query_params.get('teamId')
        skaters_qs = scoped_skaters(request.user)
        if team_id:
            skaters_qs = skaters_qs.filter(team_id=team_id)

        return Response(SkaterSerializer(skaters_qs, many=True).data)

    elif request.method == 'POST':
        if not has_scope(request.user, Scope.SKATERS_WRITE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        serializer = SkaterSerializer(data=request.data)
        if serializer.is_valid():
            error = validate_in_scope(serializer, 'team', scoped_teams(request.user), 'teamId')
            if error:
                return error
            skater = serializer.save()
            return Response(SkaterSerializer(skater).data, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    elif request.method == 'PUT':
        if not has_scope(request.user, Scope.SKATERS_WRITE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        skater_id = request.query_params.get('id')
        if not skater_id:
            return Response({'error': 'id parameter required'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            skater = scoped_skaters(request.user).get(id=skater_id)
        except Skater.DoesNotExist:
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        serializer = SkaterSerializer(skater, data=request.data, partial=True)
        if serializer.is_valid():
            error = validate_in_scope(serializer, 'team', scoped_teams(request.user), 'teamId')
            if error:
                return error
            skater = serializer.save()
            return Response(SkaterSerializer(skater).data)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    elif request.method == 'DELETE':
        if not has_scope(request.user, Scope.SKATERS_WRITE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        skater_id = request.query_params.get('id')
        if not skater_id:
            return Response({'error': 'id parameter required'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            skater = scoped_skaters(request.user).get(id=skater_id)
        except Skater.DoesNotExist:
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        skater.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def skater_actions(request):
    """Get permitted actions for skaters."""
    if not has_scope(request.user, Scope.SKATERS_READ):
        return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

    actions = []
    user_scopes = get_scopes_for_user(request.user)

    can_edit = Scope.SKATERS_WRITE in user_scopes
    if can_edit:
        actions.append('edit')
        skater_id = request.query_params.get('id')
        if skater_id and scoped_skaters(request.user).filter(id=skater_id).exists():
            actions.append('delete')

    return Response(actions)


# =============================================================================
# Team Color Views
# =============================================================================

@api_view(['GET', 'POST', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def team_colors(request):
    """Handle CRUD operations of the team colors, which all tenants share."""
    if request.method == 'GET':
        if not has_scope(request.user, Scope.GAMES_READ):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)
        return Response(TeamColorSerializer(TeamColor.objects.all(), many=True).data)

    if request.method == 'POST':
        # Colors are also added while editing a game.
        if not (has_scope(request.user, Scope.GAMES_WRITE) or has_scope(request.user, Scope.COLORS_WRITE)):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)
        color = None
    else:
        if not has_scope(request.user, Scope.COLORS_WRITE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)
        color_id = request.query_params.get('id')
        if not color_id:
            return Response({'error': 'id parameter required'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            color = TeamColor.objects.get(id=color_id)
        except (TeamColor.DoesNotExist, ValueError):
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

    if request.method == 'DELETE':
        color.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    serializer = TeamColorSerializer(color, data=request.data, partial=color is not None)
    if not serializer.is_valid():
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    name = serializer.validated_data.get('name')
    if name and TeamColor.objects.filter(name__iexact=name).exclude(id=color.id if color else 0).exists():
        return Response({'name': 'There is already a color with this name'}, status=status.HTTP_400_BAD_REQUEST)

    if color:
        return Response(TeamColorSerializer(serializer.save()).data)
    color = serializer.save(code=uuid.uuid4().hex)
    return Response(TeamColorSerializer(color).data, status=status.HTTP_201_CREATED)


# =============================================================================
# Game Views
# =============================================================================

@api_view(['GET', 'POST', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def games(request):
    """Handle game CRUD operations."""
    if request.method == 'GET':
        if not has_scope(request.user, Scope.GAMES_READ):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        visible_qs = scoped_games(request.user)
        game_id = request.query_params.get('id')
        if game_id:
            try:
                game = visible_qs.get(id=game_id)
                return Response(GameSerializer(game).data)
            except Game.DoesNotExist:
                return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        # Filter by team
        team_id = request.query_params.get('teamId')
        games_qs = visible_qs
        if team_id:
            games_qs = games_qs.filter(team_1_id=team_id) | games_qs.filter(team_2_id=team_id)

        return Response(GameSerializer(games_qs, many=True).data)

    elif request.method == 'POST':
        if not has_scope(request.user, Scope.GAMES_WRITE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        tenant_error = write_requires_current_tenant(request.user)
        if tenant_error:
            return tenant_error

        requested_tenant_ids = request.data.get('tenantIds')
        tenant_ids, tenant_error = parse_and_validate_tenant_ids(request.user, requested_tenant_ids)
        if tenant_error:
            return tenant_error
        if tenant_ids is None:
            tenant_ids = [request.user.current_tenant_id]

        payload = request.data.copy()
        payload.pop('tenantIds', None)
        serializer = GameSerializer(data=payload)
        if serializer.is_valid():
            error = validate_game_teams(request.user, serializer)
            if error:
                return error
            game = serializer.save()
            game.tenants.set(Tenant.objects.filter(id__in=tenant_ids))
            return Response(GameSerializer(game).data, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    elif request.method == 'PUT':
        if not has_scope(request.user, Scope.GAMES_WRITE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        tenant_error = write_requires_current_tenant(request.user)
        if tenant_error:
            return tenant_error

        game_id = request.query_params.get('id')
        if not game_id:
            return Response({'error': 'id parameter required'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            game = scoped_games(request.user).get(id=game_id)
        except Game.DoesNotExist:
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        tenant_ids = None
        if 'tenantIds' in request.data:
            tenant_ids, tenant_error = parse_and_validate_tenant_ids(request.user, request.data.get('tenantIds'))
            if tenant_error:
                return tenant_error

        payload = request.data.copy()
        payload.pop('tenantIds', None)
        serializer = GameSerializer(game, data=payload, partial=True)
        if serializer.is_valid():
            error = validate_game_teams(request.user, serializer, game)
            if error:
                return error
            game = serializer.save()
            if tenant_ids is not None:
                game.tenants.set(Tenant.objects.filter(id__in=tenant_ids))
            return Response(GameSerializer(game).data)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    elif request.method == 'DELETE':
        if not has_scope(request.user, Scope.GAMES_WRITE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        tenant_error = write_requires_current_tenant(request.user)
        if tenant_error:
            return tenant_error

        game_id = request.query_params.get('id')
        if not game_id:
            return Response({'error': 'id parameter required'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            game = scoped_games(request.user).get(id=game_id)
        except Game.DoesNotExist:
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        game.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def game_live(request):
    """Get the currently live game."""
    if not has_scope(request.user, Scope.LIVE_READ):
        return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

    live_qs = scoped_games(request.user).filter(is_live=True)

    try:
        game = live_qs.get()
        return Response(GameSerializer(game).data)
    except Game.DoesNotExist:
        return Response({'error': 'No live game'}, status=status.HTTP_404_NOT_FOUND)
    except Game.MultipleObjectsReturned:
        # If multiple live games, return the first one
        game = live_qs.first()
        return Response(GameSerializer(game).data)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def game_actions(request):
    """Get permitted actions for games."""
    if not has_scope(request.user, Scope.GAMES_READ):
        return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

    actions = []
    user_scopes = get_scopes_for_user(request.user)

    can_edit = Scope.GAMES_WRITE in user_scopes
    if can_edit:
        actions.append('edit')
        game_id = request.query_params.get('id')
        if game_id and scoped_games(request.user).filter(id=game_id).exists():
            actions.append('delete')

    return Response(actions)


# =============================================================================
# TeamLine Views
# =============================================================================

@api_view(['GET', 'POST', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def team_lines(request):
    """Handle team line CRUD operations."""
    if request.method == 'GET':
        if not has_scope(request.user, Scope.TEAMS_READ):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        line_id = request.query_params.get('id')
        if line_id:
            try:
                line = scoped_lines(request.user).get(id=line_id)
                return Response(TeamLineSerializer(line).data)
            except TeamLine.DoesNotExist:
                return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        # Filter by team
        team_id = request.query_params.get('teamId')
        lines_qs = scoped_lines(request.user)
        if team_id:
            lines_qs = lines_qs.filter(team_id=team_id)

        return Response(TeamLineSerializer(lines_qs, many=True).data)

    elif request.method == 'POST':
        if not has_scope(request.user, Scope.TEAMS_WRITE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        serializer = TeamLineSerializer(data=request.data)
        if serializer.is_valid():
            error = validate_in_scope(serializer, 'team', scoped_teams(request.user), 'teamId')
            if error:
                return error
            line = serializer.save()
            return Response(TeamLineSerializer(line).data, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    elif request.method == 'PUT':
        if not has_scope(request.user, Scope.TEAMS_WRITE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        line_id = request.query_params.get('id')
        if not line_id:
            return Response({'error': 'id parameter required'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            line = scoped_lines(request.user).get(id=line_id)
        except TeamLine.DoesNotExist:
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        serializer = TeamLineSerializer(line, data=request.data, partial=True)
        if serializer.is_valid():
            error = validate_in_scope(serializer, 'team', scoped_teams(request.user), 'teamId')
            if error:
                return error
            line = serializer.save()
            return Response(TeamLineSerializer(line).data)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    elif request.method == 'DELETE':
        if not has_scope(request.user, Scope.TEAMS_WRITE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        line_id = request.query_params.get('id')
        if not line_id:
            return Response({'error': 'id parameter required'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            line = scoped_lines(request.user).get(id=line_id)
        except TeamLine.DoesNotExist:
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        line.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def team_line_actions(request):
    """Get permitted actions for team lines."""
    if not has_scope(request.user, Scope.TEAMS_READ):
        return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

    actions = []
    user_scopes = get_scopes_for_user(request.user)

    can_edit = Scope.TEAMS_WRITE in user_scopes
    if can_edit:
        actions.append('edit')
        line_id = request.query_params.get('id')
        if line_id and scoped_lines(request.user).filter(id=line_id).exists():
            actions.append('delete')

    return Response(actions)


# =============================================================================
# Jam Views
# =============================================================================

@api_view(['GET', 'POST', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def jams(request):
    """Handle jam CRUD operations."""
    scoped_qs = Jam.objects.filter(game__in=scoped_games(request.user)).distinct()

    if request.method == 'GET':
        if not has_scope(request.user, Scope.JAMS_READ):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        if request_targets_specific_jam(request):
            jam, error_response = get_scoped_jam_from_request(request, scoped_qs)
            if error_response:
                return error_response
            return Response(JamSerializer(jam).data)

        # Filter by game
        game_id = request.query_params.get('gameId')
        jams_qs = scoped_qs

        if game_id:
            jams_qs = jams_qs.filter(game_id=game_id)

        # Delta fetch: when ?updatedAfter is supplied, return only jams changed
        # since that timestamp plus the full set of current jam ids, so the
        # client can both merge updates and prune deleted jams. Without it we
        # keep returning a bare array (initial full load / legacy contract).
        updated_after = request.query_params.get('updatedAfter')
        if updated_after is not None:
            parsed = parse_datetime(updated_after)
            if parsed is None:
                return Response(
                    {'error': 'Invalid updatedAfter timestamp'},
                    status=status.HTTP_400_BAD_REQUEST,
                )
            changed_qs = jams_qs.filter(updated_on__gt=parsed)
            return Response({
                'jams': JamSerializer(changed_qs, many=True).data,
                'allIds': list(jams_qs.values_list('id', flat=True)),
            })

        return Response(JamSerializer(jams_qs, many=True).data)

    elif request.method == 'POST':
        if not has_scope(request.user, Scope.JAMS_WRITE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        tenant_error = write_requires_current_tenant(request.user)
        if tenant_error:
            return tenant_error

        game_id = request.data.get('gameId')
        if game_id and not scoped_games(request.user).filter(id=game_id).exists():
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        jam, error_response = get_scoped_jam_from_payload(request.data, scoped_qs)
        if error_response:
            return error_response

        is_update = jam is not None
        serializer = JamSerializer(jam, data=request.data, partial=is_update)
        if serializer.is_valid():
            with transaction.atomic():
                jam = serializer.save()
                recalculate_game_score(jam.game_id)
            response_status = status.HTTP_200_OK if is_update else status.HTTP_201_CREATED
            return Response(JamSerializer(jam).data, status=response_status)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    elif request.method == 'PUT':
        if not has_scope(request.user, Scope.JAMS_WRITE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        tenant_error = write_requires_current_tenant(request.user)
        if tenant_error:
            return tenant_error

        jam, error_response = get_scoped_jam_from_request(request, scoped_qs)
        if error_response:
            return error_response

        game_id = request.data.get('gameId')
        if game_id and not scoped_games(request.user).filter(id=game_id).exists():
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        serializer = JamSerializer(jam, data=request.data, partial=True)
        if serializer.is_valid():
            with transaction.atomic():
                jam = serializer.save()
                recalculate_game_score(jam.game_id)
            return Response(JamSerializer(jam).data)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    elif request.method == 'DELETE':
        if not has_scope(request.user, Scope.JAMS_WRITE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        tenant_error = write_requires_current_tenant(request.user)
        if tenant_error:
            return tenant_error

        jam, error_response = get_scoped_jam_from_request(request, scoped_qs)
        if error_response:
            return error_response

        with transaction.atomic():
            game_id = jam.game_id
            jam.delete()
            recalculate_game_score(game_id)
        return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def jam_actions(request):
    """Get permitted actions for jams."""
    if not has_scope(request.user, Scope.JAMS_READ):
        return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

    actions = []
    user_scopes = get_scopes_for_user(request.user)

    can_edit = Scope.JAMS_WRITE in user_scopes
    if can_edit:
        actions.append('edit')
        if request_targets_specific_jam(request):
            jam, error_response = get_scoped_jam_from_request(
                request,
                Jam.objects.filter(game__in=scoped_games(request.user)).distinct(),
            )
            if jam is not None and error_response is None:
                actions.append('delete')

    return Response(actions)


# =============================================================================
# StatsBook Views
# =============================================================================

@api_view(['GET', 'POST', 'DELETE'])
@permission_classes([IsAuthenticated])
def statsbooks(request):
    """Summarize, upload or remove the StatsBook of a game (?gameId=)."""
    scope = Scope.GAMES_READ if request.method == 'GET' else Scope.GAMES_WRITE
    if not has_scope(request.user, scope):
        return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

    if request.method != 'GET':
        tenant_error = write_requires_current_tenant(request.user)
        if tenant_error:
            return tenant_error

    game_id = request.query_params.get('gameId')
    if not game_id:
        return Response({'error': 'gameId parameter required'}, status=status.HTTP_400_BAD_REQUEST)

    try:
        game = scoped_games(request.user).get(id=game_id)
    except (Game.DoesNotExist, ValueError):
        return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

    if request.method == 'POST':
        return upload_statsbook(request, game)

    try:
        statsbook = StatsBook.objects.get(game=game)
    except StatsBook.DoesNotExist:
        return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

    if request.method == 'DELETE':
        statsbook.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)

    return Response(StatsBookSerializer(statsbook).data)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def statsbook_jams(request):
    """The jams in the StatsBook of a game (?gameId=): scores, line-ups and penalties."""
    if not has_scope(request.user, Scope.GAMES_READ):
        return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

    game_id = request.query_params.get('gameId')
    if not game_id:
        return Response({'error': 'gameId parameter required'}, status=status.HTTP_400_BAD_REQUEST)

    try:
        game = scoped_games(request.user).get(id=game_id)
        statsbook = StatsBook.objects.get(game=game)
    except (Game.DoesNotExist, StatsBook.DoesNotExist, ValueError):
        return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)
    return Response(serialize_jams(statsbook))


def upload_statsbook(request, game):
    """Parse the uploaded file and store it with the game, replacing an earlier upload.

    The StatsBook's home team can be either team of the game. When the names don't tell
    which, the answer is a 409: the client asks the user and sends homeTeam (1 or 2).
    """
    if not game.is_finished:
        return Response({'error': 'The game is not finished'}, status=status.HTTP_400_BAD_REQUEST)
    if not game.team_1_id or not game.team_2_id:
        return Response({'error': 'Select both teams of the game first'}, status=status.HTTP_400_BAD_REQUEST)

    file = request.FILES.get('file')
    if file is None:
        return Response({'error': 'file required'}, status=status.HTTP_400_BAD_REQUEST)
    if file.size > MAX_FILE_SIZE:
        return Response({'error': 'This file is too large to be a StatsBook'}, status=status.HTTP_400_BAD_REQUEST)

    home_team = request.data.get('homeTeam')
    if home_team not in (None, '1', '2'):
        return Response({'error': 'homeTeam must be 1 or 2'}, status=status.HTTP_400_BAD_REQUEST)

    try:
        book = parse_statsbook(file)
    except StatsBookError as error:
        return Response({'error': str(error)}, status=status.HTTP_400_BAD_REQUEST)

    try:
        statsbook = import_statsbook(book, game, file.name, int(home_team) if home_team else None)
    except SidesUnclearError:
        return Response({
            'error': 'The teams in the StatsBook do not match the teams of this game',
            'homeTeam': str(book.teams[HOME]),
            'awayTeam': str(book.teams[AWAY]),
        }, status=status.HTTP_409_CONFLICT)
    return Response(StatsBookSerializer(statsbook).data, status=status.HTTP_201_CREATED)
