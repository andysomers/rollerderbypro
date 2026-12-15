from django.db import transaction
from rest_framework import serializers as drf_serializers, status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import IsAuthenticated
from rest_framework.response import Response

from .serializers import CurrentUserSerializer, AdminUserSerializer, TenantSerializer
from .scopes import Scope, get_scopes_for_user
from . import services
from .models import Tenant, User, UserEvent, UserTenant

from apps.authentication import keycloak_admin
from apps.courses.models import Course
from apps.learning.models import Test
from apps.stats.models import Game, League


def visible_users(user):
    """Administrators see every account; others only people in their active tenant."""
    if user.is_administrator:
        return User.objects.all()
    if not user.current_tenant_id:
        return User.objects.none()
    return User.objects.filter(tenants__id=user.current_tenant_id).distinct()


def has_scope(user, scope):
    """Check if user has a specific scope."""
    return scope in get_scopes_for_user(user)


def clean_derby_numbers(user, derby_numbers):
    """Validate derby numbers by tenant id. Returns (derby numbers, error message)."""
    if not isinstance(derby_numbers, dict):
        return {}, 'Derby numbers must be given by tenant id'

    # JSON object keys are always strings
    tenant_ids = {str(tenant_id) for tenant_id in user.tenants.values_list('id', flat=True)}
    max_length = UserTenant._meta.get_field('derby_number').max_length
    cleaned = {}
    for tenant_id, derby_number in derby_numbers.items():
        if tenant_id not in tenant_ids:
            return {}, 'Derby numbers can only be set for your own tenants'
        if not isinstance(derby_number, str):
            return {}, 'Derby number must be text'
        derby_number = derby_number.strip()
        if len(derby_number) > max_length:
            return {}, f'Derby number should be at most {max_length} characters'
        cleaned[int(tenant_id)] = derby_number
    return cleaned, None


@api_view(['GET', 'POST'])
@permission_classes([IsAuthenticated])
def current_user(request):
    """
    GET: Return the current authenticated user's details.
    POST: Update the current user's profile (display name, pronouns, current tenant,
    derby numbers by tenant id).
    The username belongs to Keycloak and is not editable here.
    """
    user = request.user

    if request.method == 'GET':
        serializer = CurrentUserSerializer(user)
        return Response(serializer.data)

    elif request.method == 'POST':
        data = request.data
        errors = {}

        display_name = data.get('displayName')
        if display_name is not None:
            if len(display_name) < 3:
                errors['displayName'] = 'Display name should be at least 3 characters'
            else:
                user.display_name = display_name

        pronouns = data.get('pronouns')
        if pronouns is not None:
            user.pronouns = pronouns

        tenant_ids = data.get('tenantIds')
        if tenant_ids is not None:
            errors['tenantIds'] = 'Tenant memberships are read-only'

        if 'currentTenantId' in data:
            current_tenant_id = data.get('currentTenantId')
            if current_tenant_id in (None, ''):
                user.current_tenant = None
            else:
                try:
                    current_tenant_id = int(current_tenant_id)
                except (TypeError, ValueError, OverflowError):
                    errors['currentTenantId'] = 'Current tenant must be a valid tenant id'
                else:
                    if not user.tenants.filter(id=current_tenant_id).exists():
                        errors['currentTenantId'] = 'Current tenant must be one of tenantIds'
                    else:
                        user.current_tenant_id = current_tenant_id

        derby_numbers = data.get('derbyNumbers')
        if derby_numbers is None:
            derby_numbers = {}
        else:
            derby_numbers, derby_numbers_error = clean_derby_numbers(user, derby_numbers)
            if derby_numbers_error:
                errors['derbyNumbers'] = derby_numbers_error

        if errors:
            return Response(errors, status=status.HTTP_400_BAD_REQUEST)

        with transaction.atomic():
            user.save()
            for tenant_id, derby_number in derby_numbers.items():
                user.user_tenants.filter(tenant_id=tenant_id).update(derby_number=derby_number)
        serializer = CurrentUserSerializer(user)
        return Response(serializer.data)


@api_view(['GET', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def users(request):
    """
    User administration. Accounts are created by the first Keycloak sign-in, so there is
    no POST; administrators edit roles and tenant memberships.
    """
    if request.method == 'GET':
        if not has_scope(request.user, Scope.USERS_READ):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        users_qs = visible_users(request.user)
        user_id = request.query_params.get('id')
        username = request.query_params.get('username')

        if user_id:
            try:
                user = users_qs.get(id=user_id)
                return Response(AdminUserSerializer(user).data)
            except (User.DoesNotExist, ValueError):
                return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        if username:
            try:
                user = users_qs.get(username=username)
                return Response(AdminUserSerializer(user).data)
            except User.DoesNotExist:
                return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        return Response(AdminUserSerializer(users_qs.order_by('display_name'), many=True).data)

    if request.method == 'PUT':
        if not has_scope(request.user, Scope.USERS_WRITE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        user_id = request.query_params.get('id')
        if not user_id:
            return Response({'error': 'id parameter required'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            user = User.objects.get(id=user_id)
        except User.DoesNotExist:
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        active = request.data.get('active', drf_serializers.empty)
        if active is not drf_serializers.empty and not isinstance(active, bool):
            return Response({'active': 'Must be true or false'}, status=status.HTTP_400_BAD_REQUEST)
        serializer = AdminUserSerializer(user, data=request.data, partial=True, context={'request': request})
        if not serializer.is_valid():
            return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)
        keycloak_updated = None
        try:
            with transaction.atomic():
                user = serializer.save()
                # Last: the Keycloak call cannot be rolled back, the database changes can.
                if active is not drf_serializers.empty:
                    keycloak_updated = services.set_active(user, active, request.user)
        except services.UserActionError as exc:
            return Response({'error': str(exc)}, status=exc.status)
        data = AdminUserSerializer(user).data
        if keycloak_updated is not None:
            data['keycloakUpdated'] = keycloak_updated
        return Response(data)

    if request.method == 'DELETE':
        if not has_scope(request.user, Scope.USERS_WRITE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        user_id = request.query_params.get('id')
        if not user_id:
            return Response({'error': 'id parameter required'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            user = User.objects.get(id=user_id)
        except User.DoesNotExist:
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        # Deleting is permanent (course progress and test results go with it), so the caller must repeat the username.
        if request.query_params.get('confirm') != user.username:
            return Response({'error': 'Repeat the username in "confirm" to delete this user'}, status=status.HTTP_400_BAD_REQUEST)

        data = AdminUserSerializer(user).data
        try:
            data['keycloakUpdated'] = services.delete(user, request.user)
        except services.UserActionError as exc:
            return Response({'error': str(exc)}, status=exc.status)
        return Response(data)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def user_events(request):
    """The audit log of user accounts, newest first; `userId` limits it to one account."""
    if not has_scope(request.user, Scope.USERS_WRITE):
        return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)
    events = UserEvent.objects.all()
    user_id = request.query_params.get('userId')
    if user_id:
        if not user_id.isdigit():
            return Response({'error': 'userId must be a number'}, status=status.HTTP_400_BAD_REQUEST)
        events = events.filter(user_id=user_id)
    return Response([
        {
            'id': event.id,
            'userId': event.user_id,
            'userName': event.user_name,
            'actorName': event.actor_name,
            'action': event.action,
            'details': event.details,
            'createdAt': event.created_at,
        }
        for event in events[:100]
    ])


@api_view(['POST'])
@permission_classes([IsAuthenticated])
def sync_users(request):
    """Disable the accounts whose Keycloak account was deleted or disabled there."""
    if not has_scope(request.user, Scope.USERS_WRITE):
        return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)
    if not keycloak_admin.is_configured():
        return Response({'error': 'The connection to Keycloak is not set up'}, status=status.HTTP_409_CONFLICT)
    try:
        return Response(services.sync_from_keycloak(request.user))
    except services.UserActionError as exc:
        return Response({'error': str(exc)}, status=exc.status)


@api_view(['GET', 'POST', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def tenants(request):
    """Tenant CRUD endpoint."""
    if request.method == 'GET':
        if not has_scope(request.user, Scope.TENANT_READ):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        tenant_id = request.query_params.get('id')
        if tenant_id:
            try:
                tenant = Tenant.objects.get(id=tenant_id)
                return Response(TenantSerializer(tenant).data)
            except Tenant.DoesNotExist:
                return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        tenants_qs = Tenant.objects.all()
        return Response(TenantSerializer(tenants_qs, many=True).data)

    if request.method == 'POST':
        if not has_scope(request.user, Scope.TENANT_WRITE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        serializer = TenantSerializer(data=request.data)
        if serializer.is_valid():
            tenant = serializer.save()
            return Response(TenantSerializer(tenant).data, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    if request.method == 'PUT':
        if not has_scope(request.user, Scope.TENANT_WRITE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        tenant_id = request.query_params.get('id')
        if not tenant_id:
            return Response({'error': 'id parameter required'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            tenant = Tenant.objects.get(id=tenant_id)
        except Tenant.DoesNotExist:
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        serializer = TenantSerializer(tenant, data=request.data, partial=True)
        if serializer.is_valid():
            tenant = serializer.save()
            return Response(TenantSerializer(tenant).data)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    if request.method == 'DELETE':
        if not has_scope(request.user, Scope.TENANT_WRITE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        tenant_id = request.query_params.get('id')
        if not tenant_id:
            return Response({'error': 'id parameter required'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            tenant = Tenant.objects.get(id=tenant_id)
        except Tenant.DoesNotExist:
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        has_users = UserTenant.objects.filter(tenant=tenant).exists() or User.objects.filter(current_tenant=tenant).exists()
        has_courses = Course.objects.filter(tenants=tenant).exists()
        has_tests = Test.objects.filter(tenants=tenant).exists()
        has_games = Game.objects.filter(tenants=tenant).exists()
        has_leagues = League.objects.filter(owner=tenant).exists()
        if has_users or has_courses or has_tests or has_games or has_leagues:
            return Response(
                {'error': 'Cannot delete tenant that has linked resources'},
                status=status.HTTP_409_CONFLICT,
            )

        data = TenantSerializer(tenant).data
        tenant.delete()
        return Response(data)

