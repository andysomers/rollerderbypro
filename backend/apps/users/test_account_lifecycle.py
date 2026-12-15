"""Disabling, deleting and syncing user accounts: Keycloak follows, the audit log records, safeguards hold."""
from unittest import mock

from django.core.management import call_command
from django.core.management.base import CommandError
from django.test import override_settings
from rest_framework import status
from rest_framework.test import APITestCase

from apps.authentication.keycloak_admin import KeycloakAdminError
from apps.courses.models import Course, CourseParticipant

from . import services
from .models import Tenant, User, UserEvent

ADMIN_API = 'apps.authentication.keycloak_admin'


@override_settings(KEYCLOAK_ADMIN_CLIENT_SECRET='secret')
class AccountLifecycleTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(username='admin', is_administrator=True, keycloak_id='kc-admin')
        self.member = User.objects.create_user(username='member', display_name='Member', is_skater=True, keycloak_id='kc-member')
        self.home = Tenant.objects.get(name='Home League')
        self.away = Tenant.objects.create(name='Away League', description='Second league')
        self.member.tenants.add(self.home)
        self.client.force_authenticate(user=self.admin)
        for name in ('set_enabled', 'delete_user'):
            patcher = mock.patch(f'{ADMIN_API}.{name}')
            setattr(self, name, patcher.start())
            self.addCleanup(patcher.stop)

    def url(self, user=None, **query):
        params = ''.join(f'&{key}={value}' for key, value in query.items())
        return f'/api/user/users/?id={(user or self.member).id}{params}'

    def events(self, action):
        return UserEvent.objects.filter(action=action)

    # --- disable and enable ---

    def test_disabling_a_user_disables_the_keycloak_account_and_is_logged(self):
        response = self.client.put(self.url(), {'active': False}, format='json')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data['active'])
        self.assertEqual(response.data['keycloak'], 'updated')
        self.member.refresh_from_db()
        self.assertFalse(self.member.is_active)
        self.set_enabled.assert_called_once_with('kc-member', False)
        event = self.events(UserEvent.DISABLED).get()
        self.assertEqual((event.user_id, event.actor_name), (self.member.id, 'admin'))

    def test_enabling_a_user_enables_the_keycloak_account(self):
        self.member.is_active = False
        self.member.save()

        response = self.client.put(self.url(), {'active': True}, format='json')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.member.refresh_from_db()
        self.assertTrue(self.member.is_active)
        self.set_enabled.assert_called_once_with('kc-member', True)
        self.assertEqual(self.events(UserEvent.ENABLED).count(), 1)

    def test_a_disabled_user_keeps_their_course_progress(self):
        course = Course.objects.create(display_name='Basics', category_id='SKATE')
        CourseParticipant.objects.create(course=course, user=self.member)

        self.client.put(self.url(), {'active': False}, format='json')

        self.assertTrue(CourseParticipant.objects.filter(user=self.member).exists())

    def test_nothing_changes_when_keycloak_cannot_be_updated(self):
        self.set_enabled.side_effect = KeycloakAdminError('unreachable')

        response = self.client.put(self.url(), {'active': False}, format='json')

        self.assertEqual(response.status_code, status.HTTP_502_BAD_GATEWAY)
        self.member.refresh_from_db()
        self.assertTrue(self.member.is_active)
        self.assertEqual(UserEvent.objects.filter(action=UserEvent.DISABLED).count(), 0)

    @override_settings(KEYCLOAK_ADMIN_CLIENT_SECRET='')
    def test_without_a_keycloak_connection_only_the_app_account_changes(self):
        response = self.client.put(self.url(), {'active': False}, format='json')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['keycloak'], 'not-configured')
        self.member.refresh_from_db()
        self.assertFalse(self.member.is_active)
        self.set_enabled.assert_not_called()

    def test_a_user_without_a_keycloak_account_is_only_changed_in_the_app(self):
        local = User.objects.create_user(username='seeded')

        disabled = self.client.put(self.url(local), {'active': False}, format='json')
        deleted = self.client.delete(self.url(local, confirm='seeded'))

        self.assertEqual(disabled.data['keycloak'], 'no-account')
        self.assertEqual(deleted.data['keycloak'], 'no-account')
        self.assertFalse(User.objects.filter(id=local.id).exists())
        self.set_enabled.assert_not_called()
        self.delete_user.assert_not_called()

    def test_active_must_be_true_or_false(self):
        response = self.client.put(self.url(), {'active': 'no'}, format='json')

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    # --- hard delete ---

    def test_deleting_a_user_needs_the_username_as_confirmation(self):
        for query in ({}, {'confirm': 'someone-else'}):
            with self.subTest(query=query):
                response = self.client.delete(self.url(**query))

                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(User.objects.filter(id=self.member.id).exists())
        self.delete_user.assert_not_called()

    def test_deleting_a_user_removes_their_data_and_keycloak_account_and_is_logged(self):
        course = Course.objects.create(display_name='Basics', category_id='SKATE')
        CourseParticipant.objects.create(course=course, user=self.member)

        response = self.client.delete(self.url(confirm='member'))

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['keycloak'], 'updated')
        self.assertFalse(User.objects.filter(id=self.member.id).exists())
        self.assertFalse(CourseParticipant.objects.filter(course=course).exists())
        self.delete_user.assert_called_once_with('kc-member')
        event = self.events(UserEvent.DELETED).get()
        self.assertEqual((event.user_name, event.actor_name, event.user_id), ('member', 'admin', None))

    def test_user_is_kept_when_the_keycloak_account_cannot_be_deleted(self):
        self.delete_user.side_effect = KeycloakAdminError('unreachable')

        response = self.client.delete(self.url(confirm='member'))

        self.assertEqual(response.status_code, status.HTTP_502_BAD_GATEWAY)
        self.assertTrue(User.objects.filter(id=self.member.id).exists())
        self.assertEqual(self.events(UserEvent.DELETED).count(), 0)

    # --- safeguards ---

    def test_nobody_can_disable_or_delete_their_own_account(self):
        other_admin = User.objects.create_user(username='other', is_administrator=True)
        for response in (
            self.client.put(self.url(self.admin), {'active': False}, format='json'),
            self.client.delete(self.url(self.admin, confirm='admin')),
        ):
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(User.objects.get(id=self.admin.id).is_active)
        self.assertTrue(User.objects.filter(id=other_admin.id).exists())

    def test_the_last_active_administrator_cannot_be_disabled_or_deleted(self):
        # Defence in depth: the acting user is not an administrator here, so only the last-administrator rule can refuse.
        actor = User.objects.create_user(username='actor')
        for action in (lambda: services.set_active(self.admin, False, actor), lambda: services.delete(self.admin, actor)):
            with self.assertRaisesMessage(services.UserActionError, 'last administrator'):
                action()
        self.assertTrue(User.objects.get(id=self.admin.id).is_active)

    def test_another_administrator_can_be_disabled_when_one_remains(self):
        other_admin = User.objects.create_user(username='other', is_administrator=True)

        response = self.client.put(self.url(other_admin), {'active': False}, format='json')

        self.assertEqual(response.status_code, status.HTTP_200_OK)

    # --- audit log ---

    def test_role_and_league_changes_are_logged_with_old_and_new_values(self):
        self.client.put(self.url(), {
            'trainer': True, 'tenantIds': [self.home.id, self.away.id], 'currentTenantId': self.away.id,
        }, format='json')

        event = self.events(UserEvent.UPDATED).get()
        self.assertEqual(event.actor_name, 'admin')
        self.assertEqual(event.details['trainer'], {'from': False, 'to': True})
        self.assertEqual(event.details['tenants'], {'from': ['Home League'], 'to': ['Away League', 'Home League']})
        self.assertNotIn('skater', event.details)

    def test_saving_without_changes_logs_nothing(self):
        self.client.put(self.url(), {'skater': True}, format='json')

        self.assertEqual(UserEvent.objects.count(), 0)

    def test_admin_reads_the_audit_log_of_one_user_or_everyone(self):
        self.client.put(self.url(), {'trainer': True}, format='json')
        self.client.put(self.url(self.admin), {'pronouns': 'they'}, format='json')
        self.client.put(self.url(self.admin), {'bench': True}, format='json')

        everyone = self.client.get('/api/user/users/events/')
        one = self.client.get(f'/api/user/users/events/?userId={self.member.id}')

        self.assertEqual(len(everyone.data), 2)
        self.assertEqual([event['userName'] for event in one.data], ['member'])
        self.assertEqual(one.data[0]['actorName'], 'admin')

    def test_only_administrators_read_the_audit_log(self):
        trainer = User.objects.create_user(username='trainer', is_trainer=True)
        self.client.force_authenticate(user=trainer)

        response = self.client.get('/api/user/users/events/')

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    # --- sync with Keycloak ---

    def sync(self, keycloak_users):
        with mock.patch(f'{ADMIN_API}.list_users', return_value=keycloak_users):
            return self.client.post('/api/user/users/sync/')

    def test_sync_disables_users_whose_keycloak_account_is_gone_or_disabled(self):
        gone = User.objects.create_user(username='gone', keycloak_id='kc-gone')
        off = User.objects.create_user(username='off', keycloak_id='kc-off')

        response = self.sync({'kc-admin': True, 'kc-member': True, 'kc-off': False})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(sorted(response.data['disabled']), ['gone', 'off'])
        self.assertFalse(User.objects.get(id=gone.id).is_active)
        self.assertFalse(User.objects.get(id=off.id).is_active)
        self.assertTrue(User.objects.get(id=self.member.id).is_active)
        self.assertEqual(self.events(UserEvent.KEYCLOAK_SYNC).count(), 2)

    def test_sync_never_deletes_from_the_screen(self):
        self.sync({'kc-admin': True})

        self.assertTrue(User.objects.filter(id=self.member.id).exists())

    def test_sync_skips_the_acting_administrator_and_the_last_administrator(self):
        other = User.objects.create_user(username='other', is_administrator=True, keycloak_id='kc-other')

        response = self.sync({'kc-member': True})

        self.assertIn('admin', response.data['skipped'])
        self.assertTrue(User.objects.get(id=self.admin.id).is_active)
        # `other` is disabled first; `admin` is then the last active administrator anyway.
        self.assertFalse(User.objects.get(id=other.id).is_active)

    def test_sync_refuses_an_empty_or_unknown_realm(self):
        with mock.patch(f'{ADMIN_API}.list_users', side_effect=KeycloakAdminError('Keycloak returned no users')):
            response = self.client.post('/api/user/users/sync/')

        self.assertEqual(response.status_code, status.HTTP_502_BAD_GATEWAY)
        self.assertTrue(User.objects.get(id=self.member.id).is_active)

    def test_command_can_delete_users_whose_keycloak_account_is_gone(self):
        with mock.patch(f'{ADMIN_API}.list_users', return_value={'kc-admin': True}):
            call_command('sync_keycloak_users', '--delete')

        self.assertFalse(User.objects.filter(id=self.member.id).exists())
        self.assertEqual(self.events(UserEvent.DELETED).count(), 1)

    @override_settings(KEYCLOAK_ADMIN_CLIENT_SECRET='')
    def test_sync_needs_the_keycloak_connection(self):
        response = self.client.post('/api/user/users/sync/')
        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        with self.assertRaises(CommandError):
            call_command('sync_keycloak_users')

    def test_only_administrators_can_sync(self):
        self.client.force_authenticate(user=User.objects.create_user(username='trainer', is_trainer=True))

        response = self.client.post('/api/user/users/sync/')

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)


class KeycloakAdminSignInTests(APITestCase):
    @override_settings(KEYCLOAK_ADMIN_CLIENT_SECRET='wrong', KEYCLOAK_ADMIN_CLIENT_ID='rollerderbypro-admin')
    def test_a_refused_admin_client_login_names_the_client_in_the_error(self):
        import urllib.error
        from apps.authentication import keycloak_admin

        refused = urllib.error.HTTPError('http://keycloak/token', 401, 'Unauthorized', {}, None)
        with mock.patch('urllib.request.urlopen', side_effect=refused):
            with self.assertRaisesMessage(KeycloakAdminError, 'rollerderbypro-admin'):
                keycloak_admin.list_users()
