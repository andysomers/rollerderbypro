from rest_framework.decorators import api_view, permission_classes
from rest_framework.permissions import AllowAny, IsAuthenticated
from rest_framework.response import Response

from apps.users.serializers import CurrentUserSerializer


@api_view(['GET'])
@permission_classes([AllowAny])
def health_check(request):
    """Health check endpoint."""
    return Response({'status': 'ok', 'message': 'Django API is running'})


@api_view(['GET'])
@permission_classes([IsAuthenticated])
def session(request):
    """The signed-in user's roles, scopes and tenants, for the UI session."""
    return Response(CurrentUserSerializer(request.user).data)
