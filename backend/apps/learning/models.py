"""
Learning models for tests and assessments.

Includes: Test, TestQuestion, TestSubmission
"""
from django.db import models

from apps.users.models import Tenant, User


class TestCategory:
    """Test category choices."""

    ROOKIES = 'ROOKIES'
    OFFICIATING_RULES = 'OFFICIATING_RULES'
    RULES = 'RULES'
    STRATEGIES = 'STRATEGIES'

    CHOICES = [
        (ROOKIES, 'Rookies'),
        (OFFICIATING_RULES, 'Officiating Rules'),
        (RULES, 'Rules'),
        (STRATEGIES, 'Strategies'),
    ]

    VALUES = [ROOKIES, OFFICIATING_RULES, RULES, STRATEGIES]


class TestType:
    """Test type choices."""

    MANDATORY = 'mandatory'
    TEST = 'test'
    PRACTICE = 'practice'
    NONE = 'none'

    CHOICES = [
        (MANDATORY, 'Mandatory'),
        (TEST, 'Test'),
        (PRACTICE, 'Practice'),
        (NONE, 'None'),
    ]

    VALUES = [MANDATORY, TEST, PRACTICE, NONE]


class Test(models.Model):
    """A test or assessment."""

    display_name = models.CharField(max_length=100, db_column='displayName')
    description = models.TextField(blank=True, default='')
    category = models.CharField(
        max_length=50,
        choices=TestCategory.CHOICES,
        blank=True,
        default='',
    )
    difficulty = models.IntegerField(null=True, blank=True)
    test_type = models.CharField(
        max_length=20,
        choices=TestType.CHOICES,
        default=TestType.NONE,
        db_column='type',
    )
    is_study_session = models.BooleanField(default=False, db_column='isStudySession')
    is_public = models.BooleanField(default=False, db_column='isPublic')
    deadline = models.DateTimeField(null=True, blank=True)
    tenants = models.ManyToManyField(
        Tenant,
        through='TestTenant',
        related_name='tests',
        blank=True,
    )

    class Meta:
        db_table = 'test'
        ordering = ['display_name']

    def __str__(self):
        return self.display_name


class TestQuestion(models.Model):
    """A question in a test."""

    test = models.ForeignKey(
        Test,
        on_delete=models.CASCADE,
        related_name='questions',
        db_column='testId',
    )
    question = models.TextField()
    answers = models.TextField(blank=True, default='')  # JSON string of answers
    rationale = models.TextField(blank=True, default='')

    class Meta:
        db_table = 'testQuestion'
        ordering = ['test', 'id']

    def __str__(self):
        return f"Question {self.id} for {self.test.display_name}"


class TestSubmission(models.Model):
    """A user's submission for a test."""

    test = models.ForeignKey(
        Test,
        on_delete=models.CASCADE,
        related_name='submissions',
        db_column='testId',
    )
    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='test_submissions',
        db_column='userId',
    )
    is_finished = models.BooleanField(default=False, db_column='isFinished')
    answers = models.TextField(blank=True, default='')  # JSON string of answers

    class Meta:
        db_table = 'testSubmission'
        ordering = ['-id']

    def __str__(self):
        return f"{self.user.display_name}'s submission for {self.test.display_name}"


class TestTenant(models.Model):
    """Mapping of tests to tenants with access."""

    test = models.ForeignKey(
        Test,
        on_delete=models.CASCADE,
        related_name='test_tenants',
        db_column='testId',
    )
    tenant = models.ForeignKey(
        Tenant,
        on_delete=models.CASCADE,
        related_name='test_tenants',
        db_column='tenantId',
    )

    class Meta:
        db_table = 'testTenant'
        unique_together = ['test', 'tenant']
        ordering = ['test_id', 'tenant_id']

    def __str__(self):
        return f"{self.test_id} -> {self.tenant_id}"
