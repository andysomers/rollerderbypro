"""
Serializers for courses models.

Uses camelCase field names to match Angular UI expectations.
"""
from rest_framework import serializers

from apps.users.models import Tenant, User

from .html import clean_html
from .models import Course, CourseParticipant, CourseSkill, CourseSkillUser, SkillCategory


class SkillCategorySerializer(serializers.ModelSerializer):
    """Serializer for SkillCategory model."""

    class Meta:
        model = SkillCategory
        fields = ['id', 'code', 'name']
        read_only_fields = ['code']


class CourseSerializer(serializers.ModelSerializer):
    """Serializer for Course model."""

    displayName = serializers.CharField(source='display_name')
    category = serializers.SlugRelatedField(slug_field='code', queryset=SkillCategory.objects.all())
    categoryName = serializers.CharField(source='category.name', read_only=True)
    isContactSafe = serializers.BooleanField(source='is_contact_safe')
    isActive = serializers.BooleanField(source='is_active')
    tenantIds = serializers.PrimaryKeyRelatedField(
        source='tenants',
        queryset=Tenant.objects.all(),
        many=True,
        required=False,
    )

    class Meta:
        model = Course
        fields = [
            'id',
            'displayName',
            'description',
            'category',
            'categoryName',
            'isContactSafe',
            'isActive',
            'tenantIds',
        ]

    def validate_tenantIds(self, value):
        if value == []:
            raise serializers.ValidationError('At least one tenant must be provided')
        return value


class CourseSkillSerializer(serializers.ModelSerializer):
    """Serializer for CourseSkill model."""

    courseId = serializers.PrimaryKeyRelatedField(
        source='course',
        queryset=Course.objects.all(),
    )
    displayName = serializers.CharField(source='display_name')
    category = serializers.SlugRelatedField(
        slug_field='code', queryset=SkillCategory.objects.all(), allow_null=True, required=False)
    categoryName = serializers.SerializerMethodField()
    subCategory = serializers.CharField(source='sub_category', allow_blank=True, required=False)
    isActive = serializers.BooleanField(source='is_active')

    class Meta:
        model = CourseSkill
        fields = [
            'id',
            'courseId',
            'displayName',
            'description',
            'category',
            'categoryName',
            'subCategory',
            'isActive',
        ]

    def get_categoryName(self, skill):
        return skill.category.name if skill.category else ''

    def validate_description(self, value):
        # The rich text editor sends '<p></p>' for an empty field (stored as ''); only its own formatting is kept.
        return clean_html(value)


class CourseParticipantSerializer(serializers.ModelSerializer):
    """Serializer for CourseParticipant model."""

    courseId = serializers.PrimaryKeyRelatedField(
        source='course',
        queryset=Course.objects.all(),
    )
    userId = serializers.PrimaryKeyRelatedField(
        source='user',
        queryset=User.objects.all(),
    )
    isActive = serializers.BooleanField(source='is_active', required=False)

    class Meta:
        model = CourseParticipant
        fields = ['id', 'courseId', 'userId', 'status', 'isActive']


class CourseSkillUserSerializer(serializers.ModelSerializer):
    """Serializer for CourseSkillUser model."""

    userId = serializers.PrimaryKeyRelatedField(
        source='user',
        queryset=User.objects.all(),
    )
    courseSkillId = serializers.PrimaryKeyRelatedField(
        source='course_skill',
        queryset=CourseSkill.objects.all(),
    )
    selfScore = serializers.IntegerField(source='self_score', allow_null=True, required=False)
    trainerScore = serializers.IntegerField(source='trainer_score', allow_null=True, required=False)
    trainerFeedback = serializers.CharField(
        source='trainer_feedback',
        allow_blank=True,
        required=False,
    )

    class Meta:
        model = CourseSkillUser
        fields = ['id', 'userId', 'courseSkillId', 'selfScore', 'trainerScore', 'trainerFeedback']

    def validate_selfScore(self, value):
        """Validate self score is between 0 and 100."""
        if value is not None and (value < 0 or value > 100):
            raise serializers.ValidationError('Self score must be between 0 and 100')
        return value

    def validate_trainerScore(self, value):
        """Validate trainer score is between 0 and 100."""
        if value is not None and (value < 0 or value > 100):
            raise serializers.ValidationError('Trainer score must be between 0 and 100')
        return value
