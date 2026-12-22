import time
from unittest import mock

import jwt
from cryptography.hazmat.primitives.asymmetric import rsa
from django.contrib.auth.models import AnonymousUser
from django.test import TestCase, override_settings
from rest_framework import status
from rest_framework.test import APITestCase

from apps.authentication import keycloak
from apps.courses.models import Course
from apps.learning.models import Test
from apps.stats.models import Game
from apps.users.models import Tenant, User
from apps.users.scopes import Scope, get_scopes_for_user

ISSUER = 'http://keycloak.test/auth/realms/rollerderbypro'
AUDIENCE = 'rollerderbypro-api'
PRIVATE_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)
OTHER_KEY = rsa.generate_private_key(public_exponent=65537, key_size=2048)


class _StaticJwks:
    def get_signing_key_from_jwt(self, token):
        return mock.Mock(key=PRIVATE_KEY.public_key())


def make_token(key=PRIVATE_KEY, omit=(), **overrides):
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
    for name in omit:
        del claims[name]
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

    def test_sign_in_picks_an_active_league_for_a_member_without_one(self):
        away = Tenant.objects.create(name='Away League', description='Other league')
        user = User.objects.create_user(username='jane', keycloak_id='kc-sub-1')
        user.tenants.set([away, self.home])

        response = self.get_session(make_token())

        self.assertEqual(response.data['currentTenantId'], self.home.id)

    def test_sign_in_keeps_the_chosen_league_and_leaves_non_members_without_one(self):
        away = Tenant.objects.create(name='Away League', description='Other league')
        chosen = User.objects.create_user(username='jane', keycloak_id='kc-sub-1', current_tenant=away)
        chosen.tenants.set([away, self.home])
        loner = User.objects.create_user(username='loner', keycloak_id='kc-sub-2')

        self.assertEqual(self.get_session(make_token()).data['currentTenantId'], away.id)
        self.assertIsNone(self.get_session(make_token(sub='kc-sub-2', preferred_username='loner')).data['currentTenantId'])
        self.assertEqual(loner.tenants.count(), 0)

    def test_second_login_reuses_user(self):
        first = self.get_session(make_token())
        second = self.get_session(make_token())

        self.assertEqual(second.status_code, status.HTTP_200_OK)
        self.assertEqual(second.data['userId'], first.data['userId'])
        self.assertEqual(User.objects.filter(keycloak_id='kc-sub-1').count(), 1)

    def test_second_login_syncs_username_and_verified_email(self):
        self.get_session(make_token())

        self.get_session(make_token(preferred_username='renamed', email='new@example.com'))

        user = User.objects.get(keycloak_id='kc-sub-1')
        self.assertEqual(user.username, 'renamed')
        self.assertEqual(user.email, 'new@example.com')

    def test_second_login_does_not_overwrite_display_name(self):
        self.get_session(make_token())

        self.get_session(make_token(name='Somebody Else'))

        self.assertEqual(User.objects.get(keycloak_id='kc-sub-1').display_name, 'Jane Doe')

    def test_second_login_keeps_username_when_another_account_has_it(self):
        self.get_session(make_token())
        User.objects.create_user(username='taken')

        response = self.get_session(make_token(preferred_username='taken'))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(User.objects.get(keycloak_id='kc-sub-1').username, 'jane')

    def test_display_name_falls_back_to_username_without_name_claim(self):
        self.get_session(make_token(omit=['name']))
        self.assertEqual(User.objects.get(keycloak_id='kc-sub-1').display_name, 'jane')

    def test_username_and_display_name_fall_back_to_subject_without_username_claim(self):
        self.get_session(make_token(omit=['name', 'preferred_username']))

        user = User.objects.get(keycloak_id='kc-sub-1')
        self.assertEqual(user.username, 'kc-sub-1')
        self.assertEqual(user.display_name, 'kc-sub-1')

    def test_long_username_is_cut_to_150_characters(self):
        self.get_session(make_token(preferred_username='u' * 200))
        self.assertEqual(User.objects.get(keycloak_id='kc-sub-1').username, 'u' * 150)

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

    def assert_refused_but_fixed_token_accepted(self, bad_token, fixed_token, detail_fragment):
        """The bad token gets 401 for the named reason and creates nobody; the same token minus that fault logs in."""
        users_before = User.objects.count()

        refused = self.get_session(bad_token)

        self.assertEqual(refused.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertIn(detail_fragment, str(refused.data['detail']))
        self.assertEqual(User.objects.count(), users_before)

        accepted = self.get_session(fixed_token)

        self.assertEqual(accepted.status_code, status.HTTP_200_OK)
        self.assertTrue(User.objects.filter(keycloak_id='kc-sub-1').exists())

    def test_expired_token_is_refused(self):
        now = int(time.time())
        self.assert_refused_but_fixed_token_accepted(
            make_token(exp=now - 60, iat=now - 600), make_token(), 'expired')

    def test_wrong_issuer_is_refused(self):
        self.assert_refused_but_fixed_token_accepted(
            make_token(iss='http://evil.test/realms/rollerderbypro'), make_token(), 'issuer')

    def test_wrong_audience_is_refused(self):
        self.assert_refused_but_fixed_token_accepted(
            make_token(aud='account'), make_token(), "Audience doesn't match")

    def test_token_signed_by_another_key_is_refused(self):
        self.assert_refused_but_fixed_token_accepted(
            make_token(key=OTHER_KEY), make_token(), 'Signature verification failed')

    def test_token_without_required_claim_is_refused(self):
        for claim in ('sub', 'exp', 'iat', 'iss'):
            with self.subTest(missing=claim):
                self.assert_refused_but_fixed_token_accepted(
                    make_token(omit=[claim]), make_token(), claim)
                User.objects.all().delete()

    def test_token_with_other_algorithm_is_refused(self):
        now = int(time.time())
        claims = {'iss': ISSUER, 'aud': AUDIENCE, 'sub': 'kc-sub-1', 'iat': now, 'exp': now + 300}
        hs256 = jwt.encode(claims, 'a-shared-secret-that-is-long-enough-for-hmac', algorithm='HS256')
        unsigned = jwt.encode(claims, None, algorithm='none')
        for name, token in (('HS256', hs256), ('none', unsigned)):
            with self.subTest(algorithm=name):
                self.assert_refused_but_fixed_token_accepted(token, make_token(), 'alg value is not allowed')
                User.objects.all().delete()

    def test_unreachable_signing_keys_give_401_and_no_user(self):
        broken = mock.Mock()
        broken.get_signing_key_from_jwt.side_effect = jwt.PyJWKClientError('keycloak is down')
        with mock.patch.object(keycloak, '_jwks_client', return_value=broken):
            response = self.get_session(make_token())

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertIn('unavailable', str(response.data['detail']))
        self.assertFalse(User.objects.filter(keycloak_id='kc-sub-1').exists())

    def test_malformed_authorization_headers_are_refused(self):
        token = make_token()
        headers = {
            'no token': 'Bearer',
            'two tokens': f'Bearer {token} {token}',
            'non-ascii token': 'Bearer tökén',
            'other scheme': f'Basic {token}',
            'token without scheme': token,
        }
        for name, header in headers.items():
            with self.subTest(header=name):
                response = self.client.get('/api/auth/session/', HTTP_AUTHORIZATION=header)
                self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
                self.assertFalse(User.objects.exists())

    def test_bearer_scheme_is_case_insensitive(self):
        response = self.client.get('/api/auth/session/', HTTP_AUTHORIZATION=f'bearer {make_token()}')
        self.assertEqual(response.status_code, status.HTTP_200_OK)

    def test_disabled_user_is_refused(self):
        user = User.objects.create_user(username='jane', is_active=False, keycloak_id='kc-sub-1')

        refused = self.get_session(make_token())

        self.assertEqual(refused.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertIn('disabled', str(refused.data['detail']))
        self.assertEqual(User.objects.count(), 1)

        user.is_active = True
        user.save(update_fields=['is_active'])

        accepted = self.get_session(make_token())

        self.assertEqual(accepted.status_code, status.HTTP_200_OK)
        self.assertEqual(accepted.data['userId'], user.id)


class ScopeTests(TestCase):
    """Tests for scope calculation."""

    # Hand-written expected sets (deliberately not computed from scopes.py).
    BASIC = {'home-read', 'profile-read', 'profile-write', 'tenant-read'}
    SKATER = BASIC | {
        'courses-read', 'courses-write', 'skills-read', 'tests-read', 'tests-write',
        'leagues-read', 'teams-read', 'skaters-read', 'games-read', 'jams-read', 'live-read',
    }
    TRAINER = BASIC | {
        'courses-read', 'courses-write', 'courses-manage',
        'skills-read', 'skills-write',
        'tests-read', 'tests-write', 'tests-manage',
        'leagues-read', 'leagues-write', 'teams-read', 'teams-write',
        'skaters-read', 'skaters-write',
        'games-read', 'games-write', 'jams-read', 'jams-write',
        'live-read', 'users-read', 'planning-read', 'planning-write',
    }
    BENCH = BASIC | {
        'leagues-read', 'teams-read', 'skaters-read',
        'games-read', 'games-write', 'jams-read', 'jams-write', 'live-read',
    }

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
        """Skaters read and take courses/tests and read stats; nothing beyond that."""
        self.assertCountEqual(get_scopes_for_user(self.skater), self.SKATER)

    def test_trainer_scopes(self):
        """Trainers manage courses/tests, write skills and stats, read users; never write users."""
        self.assertCountEqual(get_scopes_for_user(self.trainer), self.TRAINER)

    def test_bench_scopes(self):
        """Bench coaches work on stats only: no courses, skills or tests."""
        self.assertCountEqual(get_scopes_for_user(self.bench), self.BENCH)

    def test_basic_user_scopes(self):
        """Basic users only get home, profile and tenant-read."""
        self.assertCountEqual(get_scopes_for_user(self.basic_user), self.BASIC)

    def test_trainer_and_skater_roles_union(self):
        """A skater who is also a trainer gets the union of both."""
        self.skater.is_trainer = True
        self.assertCountEqual(get_scopes_for_user(self.skater), self.SKATER | self.TRAINER)

    def test_bench_and_skater_roles_union(self):
        """A skater on the bench keeps skater scopes and adds games-write and jams-write."""
        self.skater.is_bench = True
        self.assertCountEqual(
            get_scopes_for_user(self.skater), self.SKATER | {'games-write', 'jams-write'})

    def test_unauthenticated_user_no_scopes(self):
        """Unauthenticated users have no scopes."""
        self.assertEqual(get_scopes_for_user(None), [])
        self.assertEqual(get_scopes_for_user(AnonymousUser()), [])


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

    def test_display_name_shorter_than_three_characters_is_refused(self):
        self.client.force_authenticate(user=self.user)

        response = self.client.post('/api/user/current/', {'displayName': 'ab', 'pronouns': 'she/her'})

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('displayName', response.data)
        self.user.refresh_from_db()
        self.assertEqual(self.user.display_name, 'Test User')
        self.assertEqual(self.user.pronouns, 'they/them')

    def test_display_name_of_three_characters_is_accepted(self):
        self.client.force_authenticate(user=self.user)

        response = self.client.post('/api/user/current/', {'displayName': 'abc'})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.user.refresh_from_db()
        self.assertEqual(self.user.display_name, 'abc')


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
        self.assertIn('currentTenantId', response.data)
        self.user.refresh_from_db()
        self.assertEqual(self.user.current_tenant_id, self.tenant.id)

    def test_current_tenant_valid_id_is_accepted(self):
        """Control: the same request with a real tenant id succeeds."""
        response = self.post_raw('/api/user/current/', f'{{"currentTenantId": {self.tenant.id}}}')
        self.assertEqual(response.status_code, 200)

    def test_tenant_ids_infinity_in_each_app(self):
        bodies = {
            '/api/learning/tests/': '{"displayName": "T", "type": "TEST", "isStudySession": false, "isPublic": true, "tenantIds": %s}',
            '/api/courses/courses/': '{"displayName": "C", "category": "SKATE", "isContactSafe": false, "isActive": true, "tenantIds": %s}',
            '/api/stats/games/': '{"startDate": "2030-01-01T10:00:00Z", "isLive": false, "isFinished": false, "tenantIds": %s}',
        }
        for url, template in bodies.items():
            with self.subTest(url=url):
                # Control: the same payload with a real tenant id is created.
                self.assertEqual(self.post_raw(url, template % f'[{self.tenant.id}]').status_code, 201)
                Game.objects.all().delete()
                Course.objects.all().delete()
                Test.objects.all().delete()

                response = self.post_raw(url, template % '[1e400]')

                self.assertEqual(response.status_code, 400)
                self.assertIn('tenantIds', response.data)
                self.assertEqual(Game.objects.count() + Course.objects.count() + Test.objects.count(), 0)
