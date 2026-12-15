"""
Views for courses module.

Implements CRUD operations for Course, CourseSkill, CourseParticipant, and CourseSkillUser.
"""
import uuid

from django.db.models import ProtectedError
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from apps.users.models import Tenant, User
from rest_framework.permissions import IsAuthenticated
from apps.users.scopes import Scope, get_scopes_for_user

from .models import (
    Course,
    CourseParticipant,
    CourseSkill,
    CourseSkillUser,
    CourseStatus,
    SkillCategory,
    SkillStatus,
)
from .serializers import (
    CourseParticipantSerializer,
    CourseSerializer,
    CourseSkillSerializer,
    CourseSkillUserSerializer,
    SkillCategorySerializer,
)


def has_scope(user, scope):
    """Check if user has a specific scope."""
    return scope in get_scopes_for_user(user)


def scoped_courses(user):
    """Courses visible in the user's active tenant."""
    if not user.current_tenant_id:
        return Course.objects.none()
    return Course.objects.filter(tenants__id=user.current_tenant_id).select_related('category').distinct()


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


def user_is_in_active_tenant(actor, user_id):
    """True when the user id belongs to someone in the actor's active tenant."""
    return User.objects.filter(id=user_id, tenants__id=actor.current_tenant_id).exists()


def write_requires_current_tenant(user):
    """Block writes when the actor has no active tenant context."""
    if user.current_tenant_id:
        return None
    return Response({'error': 'Current tenant is required for write operations'}, status=status.HTTP_403_FORBIDDEN)


def course_is_enrollable(user, course):
    """A course a user may join by themselves: visible to them and still active."""
    if not course.is_active or not scoped_courses(user).filter(id=course.id).exists():
        return False
    return course.is_contact_safe or not user.is_contact_safe


def course_is_visible(user, course_id):
    return scoped_courses(user).filter(id=course_id).exists()


# =============================================================================
# Enum Endpoints
# =============================================================================

@api_view(['GET', 'POST', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def skill_categories(request):
    """Handle CRUD operations of the course categories, which all tenants share.

    Anyone can read them. Whoever manages courses can add one (also while editing a course or skill);
    renaming and deleting is for administrators. A category that courses or skills still use cannot be deleted.
    """
    if request.method == 'GET':
        return Response(SkillCategorySerializer(SkillCategory.objects.all(), many=True).data)

    if request.method == 'POST':
        if not (has_scope(request.user, Scope.COURSES_MANAGE) or has_scope(request.user, Scope.CATEGORIES_WRITE)):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)
        category = None
    else:
        if not has_scope(request.user, Scope.CATEGORIES_WRITE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)
        category_id = request.query_params.get('id')
        if not category_id:
            return Response({'error': 'id parameter required'}, status=status.HTTP_400_BAD_REQUEST)
        try:
            category = SkillCategory.objects.get(id=category_id)
        except (SkillCategory.DoesNotExist, ValueError):
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

    if request.method == 'DELETE':
        try:
            category.delete()
        except ProtectedError:
            return Response(
                {'error': 'This category is still used by courses or skills'}, status=status.HTTP_409_CONFLICT)
        return Response(status=status.HTTP_204_NO_CONTENT)

    serializer = SkillCategorySerializer(category, data=request.data, partial=category is not None)
    if not serializer.is_valid():
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    name = serializer.validated_data.get('name', '').strip()
    if not name:
        return Response({'name': ['Name is required']}, status=status.HTTP_400_BAD_REQUEST)
    if SkillCategory.objects.filter(name__iexact=name).exclude(id=category.id if category else 0).exists():
        return Response({'name': ['There is already a category with this name']}, status=status.HTTP_400_BAD_REQUEST)

    if category:
        return Response(SkillCategorySerializer(serializer.save(name=name)).data)
    category = serializer.save(name=name, code=uuid.uuid4().hex)
    return Response(SkillCategorySerializer(category).data, status=status.HTTP_201_CREATED)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def course_statuses(request):
    """Return all course statuses."""
    return Response(CourseStatus.VALUES)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def skill_statuses(request):
    """Return all skill statuses."""
    return Response(SkillStatus.VALUES)


# =============================================================================
# Course Views
# =============================================================================

@api_view(['GET', 'POST', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def courses(request):
    """Handle course CRUD operations."""
    if request.method == 'GET':
        if not has_scope(request.user, Scope.COURSES_READ):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        course_id = request.query_params.get('id')
        visible_qs = scoped_courses(request.user)

        if course_id:
            try:
                course = visible_qs.get(id=course_id)
                if request.user.is_contact_safe and not course.is_contact_safe:
                    return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)
                return Response(CourseSerializer(course).data)
            except Course.DoesNotExist:
                return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        courses_qs = visible_qs
        if request.user.is_contact_safe:
            courses_qs = courses_qs.filter(is_contact_safe=True)

        category = request.query_params.get('category')
        if category:
            courses_qs = courses_qs.filter(category=category)

        return Response(CourseSerializer(courses_qs, many=True).data)

    if request.method == 'POST':
        if not has_scope(request.user, Scope.COURSES_MANAGE):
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
        serializer = CourseSerializer(data=payload)
        if serializer.is_valid():
            course = serializer.save()
            course.tenants.set(Tenant.objects.filter(id__in=tenant_ids))
            return Response(CourseSerializer(course).data, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    if request.method == 'PUT':
        if not has_scope(request.user, Scope.COURSES_MANAGE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        tenant_error = write_requires_current_tenant(request.user)
        if tenant_error:
            return tenant_error

        course_id = request.query_params.get('id')
        if not course_id:
            return Response({'error': 'id parameter required'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            course = scoped_courses(request.user).get(id=course_id)
        except Course.DoesNotExist:
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        tenant_ids = None
        if 'tenantIds' in request.data:
            tenant_ids, tenant_error = parse_and_validate_tenant_ids(request.user, request.data.get('tenantIds'))
            if tenant_error:
                return tenant_error

        payload = request.data.copy()
        payload.pop('tenantIds', None)
        serializer = CourseSerializer(course, data=payload, partial=True)
        if serializer.is_valid():
            course = serializer.save()
            if tenant_ids is not None:
                course.tenants.set(Tenant.objects.filter(id__in=tenant_ids))
            return Response(CourseSerializer(course).data)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    if request.method == 'DELETE':
        if not has_scope(request.user, Scope.COURSES_MANAGE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        tenant_error = write_requires_current_tenant(request.user)
        if tenant_error:
            return tenant_error

        course_id = request.query_params.get('id')
        if not course_id:
            return Response({'error': 'id parameter required'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            course = scoped_courses(request.user).get(id=course_id)
        except Course.DoesNotExist:
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        course.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def course_actions(request):
    """Get permitted actions for courses."""
    if not has_scope(request.user, Scope.COURSES_READ):
        return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

    actions = []
    user_scopes = get_scopes_for_user(request.user)

    if Scope.COURSES_MANAGE in user_scopes:
        actions.append('edit')
        course_id = request.query_params.get('id')
        if course_id and scoped_courses(request.user).filter(id=course_id).exists():
            actions.append('delete')

    return Response(actions)


# =============================================================================
# Skill Views (Deprecated)
# =============================================================================

@api_view(['GET', 'POST', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def skills(request):
    """Deprecated skill endpoint."""
    return Response(
        {
            'error': 'Gone',
            'message': 'Global skills were removed. Use /api/courses/course-skills/ instead.',
        },
        status=status.HTTP_410_GONE,
    )


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def skill_actions(request):
    """Deprecated skill actions endpoint."""
    return Response(
        {
            'error': 'Gone',
            'message': 'Global skills were removed. Use /api/courses/course-skills/actions/ instead.',
        },
        status=status.HTTP_410_GONE,
    )


# =============================================================================
# CourseSkill Views
# =============================================================================

@api_view(['GET', 'POST', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def course_skills(request):
    """Handle course skill CRUD operations."""
    scoped_qs = CourseSkill.objects.filter(course__in=scoped_courses(request.user)).select_related('category').distinct()

    if request.method == 'GET':
        if not has_scope(request.user, Scope.COURSES_READ):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        cs_id = request.query_params.get('id')
        if cs_id:
            try:
                cs = scoped_qs.get(id=cs_id)
                return Response(CourseSkillSerializer(cs).data)
            except CourseSkill.DoesNotExist:
                return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        cs_qs = scoped_qs
        course_id = request.query_params.get('courseId')
        if course_id:
            cs_qs = cs_qs.filter(course_id=course_id)

        return Response(CourseSkillSerializer(cs_qs, many=True).data)

    if request.method == 'POST':
        if not has_scope(request.user, Scope.COURSES_MANAGE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        tenant_error = write_requires_current_tenant(request.user)
        if tenant_error:
            return tenant_error

        course_id = request.data.get('courseId')
        if course_id and not course_is_visible(request.user, course_id):
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        serializer = CourseSkillSerializer(data=request.data)
        if serializer.is_valid():
            cs = serializer.save()
            return Response(CourseSkillSerializer(cs).data, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    if request.method == 'PUT':
        if not has_scope(request.user, Scope.COURSES_MANAGE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        tenant_error = write_requires_current_tenant(request.user)
        if tenant_error:
            return tenant_error

        cs_id = request.query_params.get('id')
        if not cs_id:
            return Response({'error': 'id parameter required'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            cs = scoped_qs.get(id=cs_id)
        except CourseSkill.DoesNotExist:
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        course_id = request.data.get('courseId')
        if course_id and not course_is_visible(request.user, course_id):
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        serializer = CourseSkillSerializer(cs, data=request.data, partial=True)
        if serializer.is_valid():
            cs = serializer.save()
            return Response(CourseSkillSerializer(cs).data)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    if request.method == 'DELETE':
        if not has_scope(request.user, Scope.COURSES_MANAGE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        tenant_error = write_requires_current_tenant(request.user)
        if tenant_error:
            return tenant_error

        cs_id = request.query_params.get('id')
        if not cs_id:
            return Response({'error': 'id parameter required'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            cs = scoped_qs.get(id=cs_id)
        except CourseSkill.DoesNotExist:
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        cs.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def course_skill_actions(request):
    """Get permitted actions for course skills."""
    if not has_scope(request.user, Scope.COURSES_READ):
        return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

    actions = []
    user_scopes = get_scopes_for_user(request.user)

    if Scope.COURSES_MANAGE in user_scopes:
        actions.append('edit')
        cs_id = request.query_params.get('id')
        if cs_id and CourseSkill.objects.filter(id=cs_id, course__in=scoped_courses(request.user)).exists():
            actions.append('delete')

    return Response(actions)


# =============================================================================
# CourseParticipant Views
# =============================================================================

@api_view(['GET', 'POST', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def course_participants(request):
    """Handle course participant CRUD operations."""
    scoped_qs = CourseParticipant.objects.filter(course__in=scoped_courses(request.user)).distinct()

    if request.method == 'GET':
        if not has_scope(request.user, Scope.COURSES_READ):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        cp_id = request.query_params.get('id')
        if cp_id:
            try:
                cp = scoped_qs.get(id=cp_id)
                return Response(CourseParticipantSerializer(cp).data)
            except CourseParticipant.DoesNotExist:
                return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        cp_qs = scoped_qs
        course_id = request.query_params.get('courseId')
        if course_id:
            cp_qs = cp_qs.filter(course_id=course_id)

        user_id = request.query_params.get('userId')
        if user_id:
            cp_qs = cp_qs.filter(user_id=user_id)

        return Response(CourseParticipantSerializer(cp_qs, many=True).data)

    if request.method == 'POST':
        if not has_scope(request.user, Scope.COURSES_WRITE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        tenant_error = write_requires_current_tenant(request.user)
        if tenant_error:
            return tenant_error

        course_id = request.data.get('courseId')
        if course_id and not course_is_visible(request.user, course_id):
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        can_manage = has_scope(request.user, Scope.COURSES_MANAGE)
        serializer = CourseParticipantSerializer(data=request.data)
        if serializer.is_valid():
            course = serializer.validated_data['course']
            participant = serializer.validated_data['user']
            if not can_manage:
                # Self-enrollment: only yourself, only in a course you may join, always as a fresh enrollment.
                if participant != request.user:
                    return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)
                if not course_is_enrollable(request.user, course):
                    return Response({'courseId': 'This course is not open to you'}, status=status.HTTP_400_BAD_REQUEST)
                cp = serializer.save(status=CourseStatus.ENROLLED, is_active=True)
            else:
                if not participant.tenants.filter(id=request.user.current_tenant_id).exists():
                    return Response({'userId': 'User is not in the active tenant'}, status=status.HTTP_400_BAD_REQUEST)
                cp = serializer.save()
            return Response(CourseParticipantSerializer(cp).data, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    if request.method == 'PUT':
        # Status and activity changes are for course managers.
        if not has_scope(request.user, Scope.COURSES_MANAGE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        tenant_error = write_requires_current_tenant(request.user)
        if tenant_error:
            return tenant_error

        cp_id = request.query_params.get('id')
        if not cp_id:
            return Response({'error': 'id parameter required'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            cp = scoped_qs.get(id=cp_id)
        except CourseParticipant.DoesNotExist:
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        course_id = request.data.get('courseId')
        if course_id and not course_is_visible(request.user, course_id):
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        serializer = CourseParticipantSerializer(cp, data=request.data, partial=True)
        if serializer.is_valid():
            participant = serializer.validated_data.get('user')
            if participant and not participant.tenants.filter(id=request.user.current_tenant_id).exists():
                return Response({'userId': 'User is not in the active tenant'}, status=status.HTTP_400_BAD_REQUEST)
            cp = serializer.save()
            return Response(CourseParticipantSerializer(cp).data)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    if request.method == 'DELETE':
        if not has_scope(request.user, Scope.COURSES_MANAGE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        tenant_error = write_requires_current_tenant(request.user)
        if tenant_error:
            return tenant_error

        cp_id = request.query_params.get('id')
        if not cp_id:
            return Response({'error': 'id parameter required'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            cp = scoped_qs.get(id=cp_id)
        except CourseParticipant.DoesNotExist:
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        cp.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def course_participant_actions(request):
    """Get permitted actions for course participants."""
    if not has_scope(request.user, Scope.COURSES_READ):
        return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

    actions = []
    user_scopes = get_scopes_for_user(request.user)

    if Scope.COURSES_MANAGE in user_scopes:
        actions.append('edit')

    cp_id = request.query_params.get('id')
    if Scope.COURSES_MANAGE in user_scopes and cp_id:
        if CourseParticipant.objects.filter(id=cp_id, course__in=scoped_courses(request.user)).exists():
            actions.append('delete')

    return Response(actions)


# =============================================================================
# CourseSkillUser Views
# =============================================================================

@api_view(['GET', 'POST', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def skill_users(request):
    """Handle course skill user CRUD operations."""
    scoped_qs = CourseSkillUser.objects.filter(course_skill__course__in=scoped_courses(request.user)).distinct()

    if request.method == 'GET':
        if not has_scope(request.user, Scope.SKILLS_READ):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        su_id = request.query_params.get('id')
        if su_id:
            try:
                su = scoped_qs.get(id=su_id)
                return Response(CourseSkillUserSerializer(su).data)
            except CourseSkillUser.DoesNotExist:
                return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        su_qs = scoped_qs

        user_id = request.query_params.get('userId')
        if user_id:
            su_qs = su_qs.filter(user_id=user_id)

        course_skill_id = request.query_params.get('courseSkillId')
        if course_skill_id:
            su_qs = su_qs.filter(course_skill_id=course_skill_id)

        return Response(CourseSkillUserSerializer(su_qs, many=True).data)

    if request.method == 'POST':
        if not has_scope(request.user, Scope.SKILLS_WRITE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        tenant_error = write_requires_current_tenant(request.user)
        if tenant_error:
            return tenant_error

        user_id = request.data.get('userId')
        course_skill_id = request.data.get('courseSkillId')
        if course_skill_id and not CourseSkill.objects.filter(
            id=course_skill_id,
            course__in=scoped_courses(request.user),
        ).exists():
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        if user_id and not user_is_in_active_tenant(request.user, user_id):
            return Response({'userId': 'User is not in the active tenant'}, status=status.HTTP_400_BAD_REQUEST)

        if user_id and course_skill_id and CourseSkillUser.objects.filter(
            user_id=user_id,
            course_skill_id=course_skill_id,
        ).exists():
            return Response({'error': 'Course skill user already exists'}, status=status.HTTP_400_BAD_REQUEST)

        serializer = CourseSkillUserSerializer(data=request.data)
        if serializer.is_valid():
            su = serializer.save()
            return Response(CourseSkillUserSerializer(su).data, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    if request.method == 'PUT':
        if not has_scope(request.user, Scope.SKILLS_WRITE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        tenant_error = write_requires_current_tenant(request.user)
        if tenant_error:
            return tenant_error

        su_id = request.query_params.get('id')
        if not su_id:
            return Response({'error': 'id parameter required'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            su = scoped_qs.get(id=su_id)
        except CourseSkillUser.DoesNotExist:
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        course_skill_id = request.data.get('courseSkillId')
        if course_skill_id and not CourseSkill.objects.filter(
            id=course_skill_id,
            course__in=scoped_courses(request.user),
        ).exists():
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        user_id = request.data.get('userId')
        if user_id and not user_is_in_active_tenant(request.user, user_id):
            return Response({'userId': 'User is not in the active tenant'}, status=status.HTTP_400_BAD_REQUEST)

        serializer = CourseSkillUserSerializer(su, data=request.data, partial=True)
        if serializer.is_valid():
            su = serializer.save()
            return Response(CourseSkillUserSerializer(su).data)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    if request.method == 'DELETE':
        if not has_scope(request.user, Scope.SKILLS_WRITE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        tenant_error = write_requires_current_tenant(request.user)
        if tenant_error:
            return tenant_error

        su_id = request.query_params.get('id')
        if not su_id:
            return Response({'error': 'id parameter required'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            su = scoped_qs.get(id=su_id)
        except CourseSkillUser.DoesNotExist:
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        su.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def skill_user_actions(request):
    """Get permitted actions for course skill users."""
    if not has_scope(request.user, Scope.SKILLS_READ):
        return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

    actions = ['read']
    user_scopes = get_scopes_for_user(request.user)

    if Scope.SKILLS_WRITE in user_scopes:
        actions.append('edit')
        su_id = request.query_params.get('id')
        if su_id and CourseSkillUser.objects.filter(
            id=su_id,
            course_skill__course__in=scoped_courses(request.user),
        ).exists():
            actions.append('delete')

    return Response(actions)
