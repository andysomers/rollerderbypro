"""Keycloak admin API client, so the app can disable or delete a person's Keycloak account.

It signs in as a service account (client credentials) of the confidential Keycloak client
`KEYCLOAK_ADMIN_CLIENT_ID`, which needs the `manage-users` and `view-users` roles of the realm-management
client (the bundled realm file creates it). Without `KEYCLOAK_ADMIN_CLIENT_SECRET` the app only changes its
own accounts and `is_configured()` is False.
"""
import json
import logging
import urllib.error
import urllib.parse
import urllib.request

from django.conf import settings

logger = logging.getLogger(__name__)

TIMEOUT = 10
PAGE_SIZE = 200


class KeycloakAdminError(Exception):
    """The Keycloak admin API could not be reached or refused the request."""


def is_configured():
    return bool(settings.KEYCLOAK_ADMIN_CLIENT_SECRET)


def _realm_url(path):
    return f'{settings.KEYCLOAK_INTERNAL_URL}/admin/realms/{settings.KEYCLOAK_REALM}{path}'


def _open(request, missing_ok=True):
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
            body = response.read()
            return json.loads(body) if body else None
    except urllib.error.HTTPError as exc:
        if exc.code == 404 and missing_ok:
            return None
        logger.warning('Keycloak admin API answered %s for %s', exc.code, request.full_url)
        raise KeycloakAdminError(f'Keycloak answered {exc.code}') from exc
    except (urllib.error.URLError, OSError, ValueError) as exc:
        logger.warning('Keycloak admin API not reachable: %s', exc)
        raise KeycloakAdminError('Keycloak could not be reached') from exc


def _token():
    data = urllib.parse.urlencode({
        'grant_type': 'client_credentials',
        'client_id': settings.KEYCLOAK_ADMIN_CLIENT_ID,
        'client_secret': settings.KEYCLOAK_ADMIN_CLIENT_SECRET,
    }).encode()
    url = f'{settings.KEYCLOAK_INTERNAL_URL}/realms/{settings.KEYCLOAK_REALM}/protocol/openid-connect/token'
    try:
        token = _open(urllib.request.Request(url, data=data, method='POST'))
    except KeycloakAdminError as exc:
        # 400/401 here: the client does not exist in the realm (an old realm import) or its secret differs.
        raise KeycloakAdminError(
            f'sign-in as the "{settings.KEYCLOAK_ADMIN_CLIENT_ID}" client failed: {exc}; '
            'check that the client exists in the realm and that its secret matches KEYCLOAK_ADMIN_CLIENT_SECRET'
        ) from exc
    if not token or 'access_token' not in token:
        raise KeycloakAdminError('Keycloak did not issue an admin token')
    return token['access_token']


def _call(method, path, body=None, missing_ok=True):
    headers = {'Authorization': f'Bearer {_token()}'}
    data = None
    if body is not None:
        data = json.dumps(body).encode()
        headers['Content-Type'] = 'application/json'
    return _open(urllib.request.Request(_realm_url(path), data=data, headers=headers, method=method), missing_ok)


def delete_user(keycloak_id):
    """Delete the Keycloak account; an account that is already gone counts as deleted."""
    _call('DELETE', f'/users/{urllib.parse.quote(keycloak_id, safe="")}')


def set_enabled(keycloak_id, enabled):
    """Enable or disable the Keycloak account (a disabled account cannot sign in)."""
    _call('PUT', f'/users/{urllib.parse.quote(keycloak_id, safe="")}', {'enabled': bool(enabled)})


def list_users():
    """All Keycloak users of the realm as {id: enabled}."""
    users = {}
    first = 0
    while True:
        # A 404 here means a wrong realm or URL, not an empty realm: never read it as "no users".
        page = _call('GET', f'/users?first={first}&max={PAGE_SIZE}&briefRepresentation=true', missing_ok=False) or []
        users.update({user['id']: bool(user.get('enabled', True)) for user in page})
        if len(page) < PAGE_SIZE:
            if not users:
                raise KeycloakAdminError('Keycloak returned no users')
            return users
        first += PAGE_SIZE
