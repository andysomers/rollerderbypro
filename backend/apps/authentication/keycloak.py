"""Authenticate API requests with Keycloak access tokens.

The Angular app signs in against Keycloak (authorization code + PKCE) and sends
the access token as `Authorization: Bearer <token>`. This class verifies the
token signature against the realm's public keys, checks issuer, audience and
expiry, and maps the token to a local `User` by its subject (`sub`) only: the
first sign-in creates the account (no roles, in the default tenant), later
sign-ins find it again and pick an active tenant if there is none. Usernames and email addresses are never used to link
accounts, so a changed or unverified email cannot take over someone else's.

Keycloak owns identity and passwords. Administrator rights come from the realm
role `KEYCLOAK_ADMIN_ROLE` and are re-read from every token, so removing the
role takes effect once the user's access token is renewed (5 minutes by
default). The other roles and tenant memberships are managed in the app.
"""
import logging
from functools import lru_cache

import jwt
from django.conf import settings
from django.db import transaction
from rest_framework.authentication import BaseAuthentication, get_authorization_header
from rest_framework.exceptions import AuthenticationFailed

from apps.users.models import Tenant, User, UserEvent

logger = logging.getLogger(__name__)


@lru_cache(maxsize=1)
def _jwks_client():
    return jwt.PyJWKClient(settings.KEYCLOAK_JWKS_URL, cache_keys=True, lifespan=300, timeout=5)


def decode_token(token):
    """Verify a Keycloak access token and return its claims."""
    try:
        signing_key = _jwks_client().get_signing_key_from_jwt(token)
        return jwt.decode(
            token,
            signing_key.key,
            algorithms=['RS256'],
            audience=settings.KEYCLOAK_AUDIENCE,
            issuer=settings.KEYCLOAK_ISSUERS,
            options={'require': ['exp', 'iat', 'sub', 'iss']},
            leeway=10,
        )
    except jwt.PyJWKClientError as exc:
        logger.warning('Could not fetch Keycloak signing keys: %s', exc)
        raise AuthenticationFailed('Authentication service unavailable') from exc
    except jwt.InvalidTokenError as exc:
        raise AuthenticationFailed(f'Invalid token: {exc}') from exc


def user_for_claims(claims):
    """Find, link or create the local user for verified token claims."""
    sub = claims['sub']
    username = (claims.get('preferred_username') or sub)[:150]
    email = (claims.get('email') or '') if claims.get('email_verified') else ''
    roles = (claims.get('realm_access') or {}).get('roles') or []
    is_admin = settings.KEYCLOAK_ADMIN_ROLE in roles

    with transaction.atomic():
        user = User.objects.select_for_update().filter(keycloak_id=sub).first()
        if user is None:
            user = _create_user(sub, username, email, claims)

        # Keep the copies of Keycloak-owned fields current; never use them to link.
        changed = []
        for field, value in (('username', username), ('email', email), ('is_administrator', is_admin)):
            if getattr(user, field) != value and not (
                field == 'username' and User.objects.filter(username=value).exclude(pk=user.pk).exists()
            ):
                setattr(user, field, value)
                changed.append(field)
        if changed:
            user.save(update_fields=changed)

        # A member of a league always has one active: e.g. after the league they were in was taken away.
        if user.current_tenant_id is None:
            first = user.tenants.order_by('id').first()
            if first is not None:
                user.current_tenant = first
                user.save(update_fields=['current_tenant'])

    if not user.is_active:
        raise AuthenticationFailed('User account is disabled')
    return user


def _create_user(sub, username, email, claims):
    if User.objects.filter(username=username).exists():
        # Taken by another account (e.g. one that was renamed in Keycloak); use the subject.
        username = sub
    user = User(
        username=username,
        email=email,
        display_name=(claims.get('name') or username)[:100],
        keycloak_id=sub,
    )
    user.set_unusable_password()
    user.save()

    tenant = Tenant.objects.order_by('id').first()
    if tenant is not None:
        user.tenants.add(tenant)
        user.current_tenant = tenant
        user.save(update_fields=['current_tenant'])
    UserEvent.objects.create(user=user, user_name=user.username, action=UserEvent.CREATED, details={'tenant': tenant.name if tenant else None})
    return user


class KeycloakAuthentication(BaseAuthentication):
    keyword = b'bearer'

    def authenticate(self, request):
        header = get_authorization_header(request).split()
        if not header or header[0].lower() != self.keyword:
            return None
        if len(header) != 2:
            raise AuthenticationFailed('Invalid Authorization header')
        try:
            token = header[1].decode('ascii')
        except UnicodeDecodeError as exc:
            raise AuthenticationFailed('Invalid Authorization header') from exc

        claims = decode_token(token)
        return user_for_claims(claims), claims

    def authenticate_header(self, request):
        return 'Bearer realm="api"'
