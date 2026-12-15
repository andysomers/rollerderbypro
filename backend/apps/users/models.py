from django.contrib.auth.models import AbstractUser
from django.db import models


class Tenant(models.Model):
    """A tenant/league organization using the platform."""

    name = models.CharField(max_length=50, unique=True)
    short_name = models.CharField(max_length=20, blank=True, default='')
    description = models.CharField(max_length=255)
    primary_color = models.CharField(max_length=7, default='#ff3c93')
    secondary_color = models.CharField(max_length=7, default='#7d9ab2')
    logo_data = models.TextField(blank=True, default='')

    class Meta:
        db_table = 'tenant'
        ordering = ['name']

    def __str__(self):
        return self.name


class User(AbstractUser):
    """Custom user model with derby-specific role fields."""

    display_name = models.CharField(max_length=100, blank=True)
    pronouns = models.CharField(max_length=50, blank=True)

    # Role flags
    is_administrator = models.BooleanField(default=False)
    is_skater = models.BooleanField(default=False)
    is_trainer = models.BooleanField(default=False)
    is_bench = models.BooleanField(default=False)
    is_contact_safe = models.BooleanField(default=False)
    # Keycloak subject ("sub" claim); set on the first Keycloak login.
    keycloak_id = models.CharField(max_length=255, unique=True, null=True, blank=True, db_column='keycloakId')
    current_tenant = models.ForeignKey(
        Tenant,
        on_delete=models.SET_NULL,
        related_name='current_users',
        db_column='currentTenantId',
        null=True,
        blank=True,
    )
    tenants = models.ManyToManyField(
        Tenant,
        through='UserTenant',
        related_name='users',
        blank=True,
    )

    class Meta:
        db_table = 'user'

    def __str__(self):
        return self.display_name or self.username


class UserTenant(models.Model):
    """Mapping of users to tenants they can access."""

    user = models.ForeignKey(
        User,
        on_delete=models.CASCADE,
        related_name='user_tenants',
        db_column='userId',
    )
    tenant = models.ForeignKey(
        Tenant,
        on_delete=models.CASCADE,
        related_name='user_tenants',
        db_column='tenantId',
    )
    # A skater can have a different number in each league.
    derby_number = models.CharField(max_length=20, blank=True, default='', db_column='derbyNumber')

    class Meta:
        db_table = 'userTenant'
        unique_together = ['user', 'tenant']
        ordering = ['user_id', 'tenant_id']

    def __str__(self):
        return f"{self.user.username} -> {self.tenant.name}"


class UserEvent(models.Model):
    """Audit log of what happened to a user account (who did what, and when).

    The names are copied so the entry stays readable after the account is deleted.
    """

    CREATED = 'created'
    UPDATED = 'updated'
    DISABLED = 'disabled'
    ENABLED = 'enabled'
    DELETED = 'deleted'
    KEYCLOAK_SYNC = 'keycloak-sync'
    ACTIONS = [CREATED, UPDATED, DISABLED, ENABLED, DELETED, KEYCLOAK_SYNC]

    user = models.ForeignKey(User, null=True, blank=True, on_delete=models.SET_NULL, related_name='events', db_column='userId')
    user_name = models.CharField(max_length=150, db_column='userName')
    actor = models.ForeignKey(
        User, null=True, blank=True, on_delete=models.SET_NULL, related_name='performed_events', db_column='actorId'
    )
    # Empty when the system did it (first sign-in, Keycloak sync).
    actor_name = models.CharField(max_length=150, blank=True, default='', db_column='actorName')
    action = models.CharField(max_length=20, choices=[(action, action) for action in ACTIONS])
    details = models.JSONField(default=dict, blank=True)
    created_at = models.DateTimeField(auto_now_add=True, db_column='createdAt')

    class Meta:
        db_table = 'userEvent'
        ordering = ['-id']

    def __str__(self):
        return f'{self.user_name}: {self.action}'
