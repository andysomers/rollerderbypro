"""
Serializers for learning models.

Uses camelCase field names to match Angular UI expectations.
"""
from rest_framework import serializers

from apps.users.models import Tenant, User

from .models import Test, TestQuestion, TestSubmission


class TestSerializer(serializers.ModelSerializer):
    """Serializer for Test model."""

    displayName = serializers.CharField(source='display_name')
    type = serializers.CharField(source='test_type')
    isStudySession = serializers.BooleanField(source='is_study_session')
    isPublic = serializers.BooleanField(source='is_public')
    tenantIds = serializers.PrimaryKeyRelatedField(
        source='tenants',
        queryset=Tenant.objects.all(),
        many=True,
        required=False,
    )

    class Meta:
        model = Test
        fields = [
            'id',
            'displayName',
            'description',
            'category',
            'difficulty',
            'type',
            'isStudySession',
            'isPublic',
            'deadline',
            'tenantIds',
        ]

    def validate_tenantIds(self, value):
        if value == []:
            raise serializers.ValidationError('At least one tenant must be provided')
        return value


class TestQuestionSerializer(serializers.ModelSerializer):
    """Serializer for TestQuestion model."""

    testId = serializers.PrimaryKeyRelatedField(
        source='test',
        queryset=Test.objects.all(),
    )

    class Meta:
        model = TestQuestion
        fields = ['id', 'testId', 'question', 'answers', 'rationale']


class TestSubmissionSerializer(serializers.ModelSerializer):
    """Serializer for TestSubmission model."""

    testId = serializers.PrimaryKeyRelatedField(
        source='test',
        queryset=Test.objects.all(),
    )
    userId = serializers.PrimaryKeyRelatedField(
        source='user',
        queryset=User.objects.all(),
    )
    userDisplayName = serializers.SerializerMethodField(read_only=True)
    isFinished = serializers.BooleanField(source='is_finished')

    def get_userDisplayName(self, obj):
        return obj.user.display_name or obj.user.username

    class Meta:
        model = TestSubmission
        fields = ['id', 'testId', 'userId', 'userDisplayName', 'isFinished', 'answers']
