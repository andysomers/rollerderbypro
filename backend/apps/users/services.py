"""Disabling, deleting and syncing user accounts, together with their Keycloak accounts and the audit log."""
import logging

from django.db import transaction

from apps.authentication import keycloak_admin
from apps.authentication.keycloak_admin import KeycloakAdminError

from .models import User, UserEvent

logger = logging.getLogger(__name__)


class UserActionError(Exception):
    """An account change that is refused; the message is meant for the person who asked."""

    def __init__(self, message, status=400):
        super().__init__(message)
        self.status = status


def log_event(user, action, actor=None, details=None):
    """Write an audit log entry. `actor` is None when the system did it."""
    return UserEvent.objects.create(
        user=user if user.pk else None,
        user_name=user.username,
        actor=actor,
        actor_name=actor.username if actor else '',
        action=action,
        details=details or {},
    )


def _would_remove_last_administrator(user):
    return user.is_administrator and user.is_active and not User.objects.filter(
        is_administrator=True, is_active=True
    ).exclude(pk=user.pk).exists()


def _check_removable(user, actor, verb):
    if user.pk == actor.pk:
        raise UserActionError(f'You cannot {verb} your own account')
    if _would_remove_last_administrator(user):
        raise UserActionError(f'You cannot {verb} the last administrator')


KEYCLOAK_UPDATED = 'updated'
KEYCLOAK_NOT_CONFIGURED = 'not-configured'  # no admin client secret: only the app account was changed
KEYCLOAK_NO_ACCOUNT = 'no-account'  # the user was never linked to a Keycloak account (e.g. seeded demo users)


def _sync_keycloak(call, keycloak_id, *args):
    """Run a Keycloak admin call; returns what happened to the Keycloak account (KEYCLOAK_* above)."""
    if not keycloak_id:
        return KEYCLOAK_NO_ACCOUNT
    if not keycloak_admin.is_configured():
        return KEYCLOAK_NOT_CONFIGURED
    try:
        call(keycloak_id, *args)
    except KeycloakAdminError as exc:
        raise UserActionError(f'Keycloak could not be updated, nothing was changed ({exc})', status=502) from exc
    return KEYCLOAK_UPDATED


def set_active(user, active, actor):
    """Disable or enable the account, here and in Keycloak. Returns what happened to the Keycloak account (None: no change)."""
    if user.is_active == active:
        return None
    if not active:
        _check_removable(user, actor, 'disable')
    with transaction.atomic():
        user.is_active = active
        user.save(update_fields=['is_active'])
        log_event(user, UserEvent.ENABLED if active else UserEvent.DISABLED, actor)
        return _sync_keycloak(keycloak_admin.set_enabled, user.keycloak_id, active)


def delete(user, actor):
    """Permanently delete the account, its data and its Keycloak account. Returns what happened to the Keycloak account."""
    _check_removable(user, actor, 'delete')
    with transaction.atomic():
        log_event(user, UserEvent.DELETED, actor, {'displayName': user.display_name})
        keycloak_id = user.keycloak_id
        user.delete()
        return _sync_keycloak(keycloak_admin.delete_user, keycloak_id)


def sync_from_keycloak(actor=None, delete_missing=False):
    """Bring the app's accounts in line with Keycloak.

    An account whose Keycloak user is gone, or disabled there, is disabled here (and deleted instead
    when `delete_missing`). Deleting is permanent, so it is never the default. The acting administrator and
    the last active administrator are skipped. Returns a summary.
    """
    try:
        keycloak_users = keycloak_admin.list_users()
    except KeycloakAdminError as exc:
        raise UserActionError(f'Keycloak could not be read ({exc})', status=502) from exc

    summary = {'disabled': [], 'deleted': [], 'skipped': []}
    for user in User.objects.exclude(keycloak_id__isnull=True).order_by('id'):
        enabled = keycloak_users.get(user.keycloak_id)
        missing = enabled is None
        if not missing and (enabled or not user.is_active):
            continue
        if (actor and user.pk == actor.pk) or _would_remove_last_administrator(user):
            # Same safeguards as a manual disable/delete: report it, change nothing.
            summary['skipped'].append(user.username)
            continue
        if missing and delete_missing:
            with transaction.atomic():
                log_event(user, UserEvent.DELETED, actor, {'reason': 'Keycloak account no longer exists'})
                user.delete()
            summary['deleted'].append(user.username)
        elif user.is_active:
            reason = 'Keycloak account no longer exists' if missing else 'Keycloak account is disabled'
            with transaction.atomic():
                user.is_active = False
                user.save(update_fields=['is_active'])
                log_event(user, UserEvent.KEYCLOAK_SYNC, actor, {'reason': reason})
            summary['disabled'].append(user.username)
    return summary
