"""
Views for learning module.

Implements CRUD operations for Test, TestQuestion, and TestSubmission.
"""
from rest_framework import status
from rest_framework.decorators import api_view, permission_classes
from rest_framework.response import Response

from apps.users.models import Tenant
from rest_framework.permissions import IsAuthenticated
from apps.users.scopes import Scope, get_scopes_for_user

from .models import Test, TestCategory, TestQuestion, TestSubmission, TestType
from .serializers import TestQuestionSerializer, TestSerializer, TestSubmissionSerializer


def has_scope(user, scope):
    """Check if user has a specific scope."""
    return scope in get_scopes_for_user(user)


def scoped_tests(user):
    """Tests visible in the user's active tenant."""
    if not user.current_tenant_id:
        return Test.objects.none()
    return Test.objects.filter(tenants__id=user.current_tenant_id).distinct()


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


# =============================================================================
# Enum Endpoints
# =============================================================================

@api_view(['GET'])
@permission_classes([IsAuthenticated])
def test_categories(request):
    """Return all test categories."""
    return Response(TestCategory.VALUES)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def test_types(request):
    """Return all test types."""
    return Response(TestType.VALUES)


# =============================================================================
# Test Views
# =============================================================================

@api_view(['GET', 'POST', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def tests(request):
    """Handle test CRUD operations."""
    if request.method == 'GET':
        if not has_scope(request.user, Scope.TESTS_READ):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        test_id = request.query_params.get('id')
        visible_qs = scoped_tests(request.user)

        if test_id:
            try:
                test = visible_qs.get(id=test_id)
                return Response(TestSerializer(test).data)
            except Test.DoesNotExist:
                return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        tests_qs = visible_qs

        category = request.query_params.get('category')
        if category:
            tests_qs = tests_qs.filter(category=category)

        test_type = request.query_params.get('type')
        if test_type:
            tests_qs = tests_qs.filter(test_type=test_type)

        return Response(TestSerializer(tests_qs, many=True).data)

    if request.method == 'POST':
        if not has_scope(request.user, Scope.TESTS_MANAGE):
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
        payload.pop('owner', None)
        payload.pop('tenantIds', None)
        serializer = TestSerializer(data=payload)
        if serializer.is_valid():
            test = serializer.save()
            test.tenants.set(Tenant.objects.filter(id__in=tenant_ids))
            return Response(TestSerializer(test).data, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    if request.method == 'PUT':
        if not has_scope(request.user, Scope.TESTS_MANAGE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        tenant_error = write_requires_current_tenant(request.user)
        if tenant_error:
            return tenant_error

        test_id = request.query_params.get('id')
        if not test_id:
            return Response({'error': 'id parameter required'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            test = scoped_tests(request.user).get(id=test_id)
        except Test.DoesNotExist:
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        tenant_ids = None
        if 'tenantIds' in request.data:
            tenant_ids, tenant_error = parse_and_validate_tenant_ids(request.user, request.data.get('tenantIds'))
            if tenant_error:
                return tenant_error

        payload = request.data.copy()
        payload.pop('owner', None)
        payload.pop('tenantIds', None)
        serializer = TestSerializer(test, data=payload, partial=True)
        if serializer.is_valid():
            test = serializer.save()
            if tenant_ids is not None:
                test.tenants.set(Tenant.objects.filter(id__in=tenant_ids))
            return Response(TestSerializer(test).data)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    if request.method == 'DELETE':
        if not has_scope(request.user, Scope.TESTS_MANAGE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        tenant_error = write_requires_current_tenant(request.user)
        if tenant_error:
            return tenant_error

        test_id = request.query_params.get('id')
        if not test_id:
            return Response({'error': 'id parameter required'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            test = scoped_tests(request.user).get(id=test_id)
        except Test.DoesNotExist:
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        test.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def test_actions(request):
    """Get permitted actions for tests."""
    if not has_scope(request.user, Scope.TESTS_READ):
        return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

    actions = []
    user_scopes = get_scopes_for_user(request.user)

    if Scope.TESTS_MANAGE in user_scopes:
        actions.append('edit')
        test_id = request.query_params.get('id')
        if test_id and scoped_tests(request.user).filter(id=test_id).exists():
            actions.append('delete')

    return Response(actions)


# =============================================================================
# TestQuestion Views
# =============================================================================

@api_view(['GET', 'POST', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def test_questions(request):
    """Handle test question CRUD operations."""
    scoped_qs = TestQuestion.objects.filter(test__in=scoped_tests(request.user)).distinct()

    if request.method == 'GET':
        if not has_scope(request.user, Scope.TESTS_READ):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        question_id = request.query_params.get('id')
        if question_id:
            try:
                question = scoped_qs.get(id=question_id)
                return Response(TestQuestionSerializer(question).data)
            except TestQuestion.DoesNotExist:
                return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        questions_qs = scoped_qs
        test_id = request.query_params.get('testId')
        if test_id:
            questions_qs = questions_qs.filter(test_id=test_id)

        return Response(TestQuestionSerializer(questions_qs, many=True).data)

    if request.method == 'POST':
        if not has_scope(request.user, Scope.TESTS_MANAGE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        tenant_error = write_requires_current_tenant(request.user)
        if tenant_error:
            return tenant_error

        test_id = request.data.get('testId')
        if test_id and not scoped_tests(request.user).filter(id=test_id).exists():
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        serializer = TestQuestionSerializer(data=request.data)
        if serializer.is_valid():
            question = serializer.save()
            return Response(TestQuestionSerializer(question).data, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    if request.method == 'PUT':
        if not has_scope(request.user, Scope.TESTS_MANAGE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        tenant_error = write_requires_current_tenant(request.user)
        if tenant_error:
            return tenant_error

        question_id = request.query_params.get('id')
        if not question_id:
            return Response({'error': 'id parameter required'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            question = scoped_qs.get(id=question_id)
        except TestQuestion.DoesNotExist:
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        test_id = request.data.get('testId')
        if test_id and not scoped_tests(request.user).filter(id=test_id).exists():
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        serializer = TestQuestionSerializer(question, data=request.data, partial=True)
        if serializer.is_valid():
            question = serializer.save()
            return Response(TestQuestionSerializer(question).data)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    if request.method == 'DELETE':
        if not has_scope(request.user, Scope.TESTS_MANAGE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        tenant_error = write_requires_current_tenant(request.user)
        if tenant_error:
            return tenant_error

        question_id = request.query_params.get('id')
        if not question_id:
            return Response({'error': 'id parameter required'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            question = scoped_qs.get(id=question_id)
        except TestQuestion.DoesNotExist:
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        question.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def test_question_actions(request):
    """Get permitted actions for test questions."""
    if not has_scope(request.user, Scope.TESTS_READ):
        return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

    actions = []
    user_scopes = get_scopes_for_user(request.user)

    if Scope.TESTS_MANAGE in user_scopes:
        actions.append('edit')
        question_id = request.query_params.get('id')
        if question_id and TestQuestion.objects.filter(id=question_id, test__in=scoped_tests(request.user)).exists():
            actions.append('delete')

    return Response(actions)


# =============================================================================
# TestSubmission Views
# =============================================================================

@api_view(['GET', 'POST', 'PUT', 'DELETE'])
@permission_classes([IsAuthenticated])
def test_submissions(request):
    """Handle test submission CRUD operations."""
    scoped_qs = TestSubmission.objects.filter(test__in=scoped_tests(request.user)).distinct()
    # Without TESTS_MANAGE a caller reads and writes only their own submissions.
    can_manage = has_scope(request.user, Scope.TESTS_MANAGE)

    if request.method == 'GET':
        if not has_scope(request.user, Scope.TESTS_READ):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        # Submissions are private to the submitter and to test managers.
        readable_qs = scoped_qs if can_manage else scoped_qs.filter(user=request.user)
        submission_id = request.query_params.get('id')
        if submission_id:
            try:
                submission = readable_qs.get(id=submission_id)
                return Response(TestSubmissionSerializer(submission).data)
            except TestSubmission.DoesNotExist:
                return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        submissions_qs = readable_qs

        test_id = request.query_params.get('testId')
        if test_id:
            submissions_qs = submissions_qs.filter(test_id=test_id)

        user_id = request.query_params.get('userId')
        if user_id:
            submissions_qs = submissions_qs.filter(user_id=user_id)

        if test_id and user_id:
            submissions_qs = submissions_qs.filter(test_id=test_id, user_id=user_id)
            if submissions_qs.exists():
                return Response(TestSubmissionSerializer(submissions_qs.first()).data)
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        return Response(TestSubmissionSerializer(submissions_qs, many=True).data)

    if request.method == 'POST':
        if not has_scope(request.user, Scope.TESTS_WRITE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        tenant_error = write_requires_current_tenant(request.user)
        if tenant_error:
            return tenant_error

        test_id = request.data.get('testId')
        if test_id and not scoped_tests(request.user).filter(id=test_id).exists():
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        serializer = TestSubmissionSerializer(data=request.data)
        if serializer.is_valid():
            if not can_manage and serializer.validated_data['user'] != request.user:
                return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)
            submission = serializer.save()
            return Response(TestSubmissionSerializer(submission).data, status=status.HTTP_201_CREATED)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    if request.method == 'PUT':
        if not has_scope(request.user, Scope.TESTS_WRITE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        tenant_error = write_requires_current_tenant(request.user)
        if tenant_error:
            return tenant_error

        submission_id = request.query_params.get('id')
        if not submission_id:
            return Response({'error': 'id parameter required'}, status=status.HTTP_400_BAD_REQUEST)

        writable_qs = scoped_qs if can_manage else scoped_qs.filter(user=request.user)
        try:
            submission = writable_qs.get(id=submission_id)
        except TestSubmission.DoesNotExist:
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        test_id = request.data.get('testId')
        if test_id and not scoped_tests(request.user).filter(id=test_id).exists():
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        serializer = TestSubmissionSerializer(submission, data=request.data, partial=True)
        if serializer.is_valid():
            if not can_manage and serializer.validated_data.get('user', request.user) != request.user:
                return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)
            submission = serializer.save()
            return Response(TestSubmissionSerializer(submission).data)
        return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

    if request.method == 'DELETE':
        if not has_scope(request.user, Scope.TESTS_MANAGE):
            return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

        tenant_error = write_requires_current_tenant(request.user)
        if tenant_error:
            return tenant_error

        submission_id = request.query_params.get('id')
        if not submission_id:
            return Response({'error': 'id parameter required'}, status=status.HTTP_400_BAD_REQUEST)

        try:
            submission = scoped_qs.get(id=submission_id)
        except TestSubmission.DoesNotExist:
            return Response({'error': 'Not found'}, status=status.HTTP_404_NOT_FOUND)

        submission.delete()
        return Response(status=status.HTTP_204_NO_CONTENT)


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def test_submission_actions(request):
    """Get permitted actions for test submissions."""
    if not has_scope(request.user, Scope.TESTS_READ):
        return Response({'error': 'Forbidden'}, status=status.HTTP_403_FORBIDDEN)

    actions = []
    user_scopes = get_scopes_for_user(request.user)

    if Scope.TESTS_WRITE in user_scopes:
        actions.append('edit')

    submission_id = request.query_params.get('id')
    if Scope.TESTS_MANAGE in user_scopes and submission_id:
        if TestSubmission.objects.filter(id=submission_id, test__in=scoped_tests(request.user)).exists():
            actions.append('delete')

    return Response(actions)
