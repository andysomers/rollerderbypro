"""
Courses models for skill tracking and course management.

Includes: Course, CourseSkill, CourseParticipant, CourseSkillUser
"""
from django.db import models

from apps.users.models import Tenant, User


class SkillCategory(models.Model):
    """A category of courses and their skills. All tenants share one list.

    Courses and skills point at the category by its code, which never changes, so renaming a category
    only changes what people see.
    """

    code = models.CharField(max_length=50, unique=True)
    name = models.CharField(max_length=50, unique=True)

    class Meta:
        db_table = 'skillCategory'
        ordering = ['id']

    def __str__(self):
        return self.name


class CourseStatus:
    """Course participant status choices."""

    ENROLLED = 'ENROLLED'
    PASSED = 'PASSED'

    CHOICES = [
        (ENROLLED, 'Enrolled'),
        (PASSED, 'Passed'),
    ]

    VALUES = [ENROLLED, PASSED]


class SkillStatus:
    """Skill user status choices."""

    OPEN = 'OPEN'
    PARTIALLY = 'PARTIALLY'
    MASTERED = 'MASTERED'

    CHOICES = [
        (OPEN, 'Open'),
        (PARTIALLY, 'Partially'),
        (MASTERED, 'Mastered'),
    ]

    VALUES = [OPEN, PARTIALLY, MASTERED]


class Course(models.Model):
    """A training course."""

    display_name = models.CharField(max_length=100, db_column='displayName')
    description = models.TextField(blank=True, default='')
    category = models.ForeignKey(
        SkillCategory, on_delete=models.PROTECT, to_field='code', db_column='category', related_name='courses',
    )
    is_contact_safe = models.BooleanField(default=False, db_column='isContactSafe')
    is_active = models.BooleanField(default=True, db_column='isActive')
    tenants = models.ManyToManyField(
        Tenant,
        through='CourseTenant',
        related_name='courses',
        blank=True,
    )

    class Meta:
        db_table = 'course'
        ordering = ['display_name']

    def __str__(self):
        return self.display_name


class CourseSkill(models.Model):
    """A skill definition that belongs to a course."""

    course = models.ForeignKey(
        Course,
        on_delete=models.CASCADE,
        related_name='course_skills',
        db_column='courseId',
    )
    display_name = models.CharField(max_length=100, db_column='displayName', blank=True, default='')
    description = models.TextField(blank=True, default='')
    category = models.ForeignKey(
        SkillCategory, on_delete=models.PROTECT, to_field='code', db_column='category', related_name='course_skills',
        null=True, blank=True,
    )
    sub_category = models.CharField(max_length=50, blank=True, default='', db_column='subCategory')
    is_active = models.BooleanField(default=True, db_column='isActive')

    class Meta:
        db_table = 'courseSkill'
        unique_together = ['course', 'display_name']
        ordering = ['course', 'display_name']

    def __str__(self):
        return f"{self.course.display_name} - {self.display_name}"


class CourseParticipant(models.Model):
    """A user's enrollment in a course."""

    course = models.ForeignKey(
        Course,
        on_delete=models.CASCADE,
        related_name='participants',
        db_column='courseId',
    )
    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='course_enrollments',
        db_column='userId',
    )
    status = models.CharField(max_length=20, choices=CourseStatus.CHOICES, default=CourseStatus.ENROLLED)
    is_active = models.BooleanField(default=True, db_column='isActive')

    class Meta:
        db_table = 'courseParticipant'
        unique_together = ['course', 'user']
        ordering = ['course', 'user']

    def __str__(self):
        return f"{self.user.display_name} in {self.course.display_name}"


class CourseSkillUser(models.Model):
    """A user's progress on a course-specific skill."""

    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='course_skill_progress',
        db_column='userId',
    )
    course_skill = models.ForeignKey(
        CourseSkill,
        on_delete=models.CASCADE,
        related_name='user_progress',
        db_column='courseSkillId',
    )
    self_score = models.IntegerField(null=True, blank=True, db_column='selfScore')
    trainer_score = models.IntegerField(null=True, blank=True, db_column='trainerScore')
    trainer_feedback = models.TextField(blank=True, default='', db_column='trainerFeedback')

    class Meta:
        db_table = 'courseSkillUser'
        unique_together = ['user', 'course_skill']
        ordering = ['user', 'course_skill']

    def __str__(self):
        return f"{self.user.display_name} - {self.course_skill.display_name}"


class CourseTenant(models.Model):
    """Mapping of courses to tenants with access."""

    course = models.ForeignKey(
        Course,
        on_delete=models.CASCADE,
        related_name='course_tenants',
        db_column='courseId',
    )
    tenant = models.ForeignKey(
        Tenant,
        on_delete=models.CASCADE,
        related_name='course_tenants',
        db_column='tenantId',
    )

    class Meta:
        db_table = 'courseTenant'
        unique_together = ['course', 'tenant']
        ordering = ['course_id', 'tenant_id']

    def __str__(self):
        return f"{self.course_id} -> {self.tenant_id}"
