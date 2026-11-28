import time
from unittest import mock

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa
from django.test import TestCase, override_settings
from rest_framework import status
from rest_framework.test import APITestCase

from apps.authentication import keycloak
from apps.users.models import Tenant, User
from apps.users.scopes import Scope, get_scopes_for_user

ISSUER = 'http://keycloak.test/auth/realms/rollerderbypro'
AUDIENCE = 'rollerderbypro-api'
PRIVATE_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
OTHER_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)


class _StaticJwks:
    def get_signing_key_from_jwt(self, token):
        return mock.Mock(key=PRIVATE_KEY.public_key())


def make_token(key=PRIVATE_KEY, **overrides):
    now = int(time.time())
    claims = {
        'iss': ISSUER,
        'aud': [AUDIENCE, 'account'],
        'sub': 'kc-sub-1',
        'iat': now,
        'exp': now + 300,
        'preferred_username': 'jane',
        'email': 'jane@example.com',
        'email_verified': True,
        'name': 'Jane Doe',
        'realm_access': {'roles': []},
    }
    claims.update(overrides)
    return jwt.encode(claims, key, algorithm='RS256')


@override_settings(KEYCLOAK_ISSUERS=[ISSUER], KEYCLOAK_AUDIENCE=AUDIENCE, KEYCLOAK_ADMIN_ROLE='administrator')
class KeycloakAuthenticationTests(APITestCase):
    def setUp(self):
        patcher = mock.patch.object(keycloak, '_jwks_client', return_value=_StaticJwks())
        patcher.start()
        self.addCleanup(patcher.stop)
        self.home = Tenant.objects.get(name='Home League')

    def get_session(self, token):
        return self.client.get('/api/auth/session/', HTTP_AUTHORIZATION=f'Bearer {token}')

    def test_health_check_is_public(self):
        response = self.client.get('/api/auth/health/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_requests_without_token_are_refused(self):
        response = self.client.get('/api/auth/session/')
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_first_login_creates_user_in_home_league(self):
        response = self.get_session(make_token())

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        user = User.objects.get(keycloak_id='kc-sub-1')
        self.assertEqual(user.username, 'jane')
        self.assertEqual(user.display_name, 'Jane Doe')
        self.assertFalse(user.has_usable_password())
        self.assertEqual(response.data['tenantIds'], [self.home.id])
        self.assertEqual(response.data['currentTenantId'], self.home.id)
        self.assertFalse(response.data['administrator'])

    def test_second_login_reuses_user(self):
        self.get_session(make_token())
        self.get_session(make_token(preferred_username='renamed'))
        self.assertEqual(User.objects.filter(keycloak_id='kc-sub-1').count(), 1)

    def test_never_links_by_username_or_email(self):
        existing = User.objects.create_user(username='jane', email='jane@example.com', is_trainer=True)

        response = self.get_session(make_token())

        self.assertNotEqual(response.data['userId'], existing.id)
        self.assertFalse(response.data['trainer'])
        existing.refresh_from_db()
        self.assertIsNone(existing.keycloak_id)
        self.assertEqual(User.objects.get(keycloak_id='kc-sub-1').username, 'kc-sub-1')

    def test_unverified_email_is_not_stored(self):
        self.get_session(make_token(email='someone@example.com', email_verified=False))
        self.assertEqual(User.objects.get(keycloak_id='kc-sub-1').email, '')

    def test_admin_realm_role_grants_administrator(self):
        response = self.get_session(make_token(realm_access={'roles': ['administrator']}))
        self.assertTrue(response.data['administrator'])
        self.assertEqual(set(response.data['scopes']), set(Scope.all_scopes()))

    def test_removing_admin_realm_role_revokes_administrator(self):
        self.get_session(make_token(realm_access={'roles': ['administrator']}))

        response = self.get_session(make_token(realm_access={'roles': []}))

        self.assertFalse(response.data['administrator'])
        self.assertFalse(User.objects.get(keycloak_id='kc-sub-1').is_administrator)

    def test_expired_token_is_refused(self):
        token = make_token(exp=int(time.time()) - 60, iat=int(time.time()) - 600)
        self.assertEqual(self.get_session(token).status_code, status.HTTP_401_UNAUTHORIZED)

    def test_wrong_issuer_is_refused(self):
        token = make_token(iss='http://evil.test/realms/rollerderbypro')
        self.assertEqual(self.get_session(token).status_code, status.HTTP_401_UNAUTHORIZED)

    def test_wrong_audience_is_refused(self):
        token = make_token(aud='account')
        self.assertEqual(self.get_session(token).status_code, status.HTTP_401_UNAUTHORIZED)

    def test_token_signed_by_another_key_is_refused(self):
        token = make_token(key=OTHER_KEY)
        self.assertEqual(self.get_session(token).status_code, status.HTTP_401_UNAUTHORIZED)

    def test_disabled_user_is_refused(self):
        User.objects.create_user(username='jane', is_active=False, keycloak_id='kc-sub-1')
        self.assertEqual(self.get_session(make_token()).status_code, status.HTTP_401_UNAUTHORIZED)


class ScopeTests(TestCase):
    """Tests for scope calculation."""

    def setUp(self):
        """Create users with different roles."""
        self.admin = User.objects.create_user(
            username='admin',
            password='pass',
            is_administrator=True,
        )
        self.skater = User.objects.create_user(
            username='skater',
            password='pass',
            is_skater=True,
        )
        self.trainer = User.objects.create_user(
            username='trainer',
            password='pass',
            is_trainer=True,
        )
        self.bench = User.objects.create_user(
            username='bench',
            password='pass',
            is_bench=True,
        )
        self.basic_user = User.objects.create_user(
            username='basic',
            password='pass',
        )

    def test_admin_has_all_scopes(self):
        """Admin users have all scopes."""
        scopes = get_scopes_for_user(self.admin)
        self.assertEqual(set(scopes), set(Scope.all_scopes()))

    def test_skater_scopes(self):
        """Skater users have appropriate scopes."""
        scopes = get_scopes_for_user(self.skater)

        # Skaters can read courses, skills, tests
        self.assertIn(Scope.COURSES_READ, scopes)
        self.assertIn(Scope.SKILLS_READ, scopes)
        self.assertIn(Scope.TESTS_READ, scopes)

        # Skaters can write to courses and tests (enrollments, submissions)
        self.assertIn(Scope.COURSES_WRITE, scopes)
        self.assertIn(Scope.TESTS_WRITE, scopes)

        # Skaters cannot manage courses or write skills
        self.assertNotIn(Scope.COURSES_MANAGE, scopes)
        self.assertNotIn(Scope.SKILLS_WRITE, scopes)

        # Skaters cannot write users
        self.assertNotIn(Scope.USERS_WRITE, scopes)

    def test_trainer_scopes(self):
        """Trainer users have management scopes."""
        scopes = get_scopes_for_user(self.trainer)

        # Trainers can manage courses and tests
        self.assertIn(Scope.COURSES_MANAGE, scopes)
        self.assertIn(Scope.TESTS_MANAGE, scopes)
        self.assertIn(Scope.SKILLS_WRITE, scopes)

        # Trainers can read users
        self.assertIn(Scope.USERS_READ, scopes)

        # Trainers cannot write users
        self.assertNotIn(Scope.USERS_WRITE, scopes)

    def test_bench_scopes(self):
        """Bench coaches have stats scopes only."""
        scopes = get_scopes_for_user(self.bench)

        # Bench coaches can manage games and jams
        self.assertIn(Scope.GAMES_WRITE, scopes)
        self.assertIn(Scope.JAMS_WRITE, scopes)

        # Bench coaches cannot access course/skill features
        self.assertNotIn(Scope.COURSES_READ, scopes)
        self.assertNotIn(Scope.SKILLS_READ, scopes)

    def test_basic_user_scopes(self):
        """Basic users have minimal scopes."""
        scopes = get_scopes_for_user(self.basic_user)

        # Basic users get home and profile
        self.assertIn(Scope.HOME_READ, scopes)
        self.assertIn(Scope.PROFILE_READ, scopes)
        self.assertIn(Scope.PROFILE_WRITE, scopes)
        self.assertIn(Scope.TENANT_READ, scopes)

        # Basic users cannot access other features
        self.assertNotIn(Scope.COURSES_READ, scopes)
        self.assertNotIn(Scope.LEAGUES_READ, scopes)
        self.assertNotIn(Scope.TENANT_WRITE, scopes)

    def test_unauthenticated_user_no_scopes(self):
        """Unauthenticated users have no scopes."""
        scopes = get_scopes_for_user(None)
        self.assertEqual(scopes, [])


class CurrentUserTests(APITestCase):
    """Tests for current user endpoint."""

    def setUp(self):
        """Create test user."""
        self.user = User.objects.create_user(
            username='testuser',
            password='testpass123',
            display_name='Test User',
            pronouns='they/them',
            is_skater=True,
        )

    def test_get_current_user(self):
        """Test GET current user returns user info."""
        self.client.force_authenticate(user=self.user)

        response = self.client.get('/api/user/current/')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['userId'], self.user.id)
        self.assertEqual(response.data['displayName'], 'Test User')
        self.assertEqual(response.data['pronouns'], 'they/them')
        self.assertTrue(response.data['skater'])

    def test_update_current_user(self):
        """Test POST current user updates profile."""
        self.client.force_authenticate(user=self.user)

        response = self.client.post('/api/user/current/', {
            'displayName': 'Updated Name',
            'pronouns': 'she/her',
        })

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['displayName'], 'Updated Name')
        self.assertEqual(response.data['pronouns'], 'she/her')

        # Verify the user was updated
        self.user.refresh_from_db()
        self.assertEqual(self.user.display_name, 'Updated Name')
        self.assertEqual(self.user.pronouns, 'she/her')


class JsonInfinityTests(APITestCase):
    """JSON 1e400 parses to infinity; int() of it raises OverflowError, which must be a 400."""

    def setUp(self):
        self.tenant = Tenant.objects.get(name='Home League')
        self.user = User.objects.create_user(username='trainer', password='testpass123', is_trainer=True, is_administrator=True)
        self.user.tenants.add(self.tenant)
        self.user.current_tenant = self.tenant
        self.user.save(update_fields=['current_tenant'])
        self.client.force_authenticate(user=self.user)

    def post_raw(self, url, body):
        return self.client.post(url, body, content_type='application/json')

    def test_current_tenant_infinity(self):
        response = self.post_raw('/api/user/current/', '{"currentTenantId": 1e400}')
        self.assertEqual(response.status_code, 400)

    def test_tenant_ids_infinity_in_each_app(self):
        bodies = {
            '/api/learning/tests/': '{"displayName": "T", "type": "TEST", "isStudySession": false, "isPublic": true, "tenantIds": [1e400]}',
            '/api/courses/courses/': '{"displayName": "C", "tenantIds": [1e400]}',
            '/api/stats/games/': '{"tenantIds": [1e400]}',
        }
        for url, body in bodies.items():
            with self.subTest(url=url):
                self.assertEqual(self.post_raw(url, body).status_code, 400)
