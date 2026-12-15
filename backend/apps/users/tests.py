from datetime import datetime

from django.utils import timezone
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from apps.courses.models import Course
from apps.learning.models import Test
from apps.stats.models import Game, League

from .models import Tenant, User

PNG_LOGO = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGNgYAAAAAMAASsJTYQAAAAASUVORK5CYII='


class TenantApiTests(APITestCase):
    """Tests for tenant CRUD endpoint."""

    def setUp(self):
        self.admin = User.objects.create_user(
            username='admin',
            password='testpass123',
            is_administrator=True,
        )
        self.user = User.objects.create_user(
            username='member',
            password='testpass123',
            is_skater=True,
        )
        self.tenant_home = Tenant.objects.get(name='Home League')
        self.tenant_away = Tenant.objects.create(name='Away League', description='Second league')

    def authenticate(self, user):
        self.client.force_authenticate(user=user)

    def test_non_admin_can_list_tenants(self):
        self.authenticate(self.user)

        response = self.client.get('/api/user/tenants/')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        tenant_names = {tenant['name'] for tenant in response.data}
        self.assertIn('Home League', tenant_names)
        self.assertIn('Away League', tenant_names)

    def test_roles_without_tenant_write_are_refused_and_nothing_changes(self):
        trainer = User.objects.create_user(username='trainer', is_trainer=True)
        bench = User.objects.create_user(username='bench', is_bench=True)
        for who in (self.user, trainer, bench, None):
            with self.subTest(user=who.username if who else 'anonymous'):
                if who is None:
                    self.client = APIClient()
                    expected = status.HTTP_401_UNAUTHORIZED
                else:
                    self.authenticate(who)
                    expected = status.HTTP_403_FORBIDDEN

                create_response = self.client.post('/api/user/tenants/', {
                    'name': 'TMP',
                    'description': 'Temporary',
                }, format='json')
                update_response = self.client.put(
                    f'/api/user/tenants/?id={self.tenant_away.id}',
                    {'name': 'Renamed', 'description': 'Updated'},
                    format='json',
                )
                delete_response = self.client.delete(f'/api/user/tenants/?id={self.tenant_away.id}')

                self.assertEqual(create_response.status_code, expected)
                self.assertEqual(update_response.status_code, expected)
                self.assertEqual(delete_response.status_code, expected)
                self.assertFalse(Tenant.objects.filter(name='TMP').exists())
                self.tenant_away.refresh_from_db()
                self.assertEqual(self.tenant_away.name, 'Away League')
                self.assertEqual(self.tenant_away.description, 'Second league')
                self.assertEqual(Tenant.objects.count(), 2)

    def test_admin_can_create_tenant(self):
        self.authenticate(self.admin)

        response = self.client.post('/api/user/tenants/', {
            'name': 'NEW',
            'shortName': 'NW',
            'description': 'New Tenant',
            'primaryColor': '#ffd000',
            'secondaryColor': '#121212',
            'logoData': PNG_LOGO,
        }, format='json')

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['shortName'], 'NW')
        self.assertEqual(response.data['primaryColor'], '#ffd000')
        self.assertEqual(response.data['secondaryColor'], '#121212')
        self.assertEqual(response.data['logoData'], PNG_LOGO)
        tenant = Tenant.objects.get(id=response.data['id'])
        self.assertEqual(
            (tenant.name, tenant.short_name, tenant.description, tenant.primary_color, tenant.secondary_color,
             tenant.logo_data),
            ('NEW', 'NW', 'New Tenant', '#ffd000', '#121212', PNG_LOGO),
        )

    def test_admin_partial_update_keeps_unspecified_fields(self):
        self.authenticate(self.admin)
        tenant = Tenant.objects.create(
            name='NEW', short_name='NW', description='New Tenant',
            primary_color='#ffd000', secondary_color='#121212', logo_data=PNG_LOGO,
        )

        response = self.client.put(
            f'/api/user/tenants/?id={tenant.id}',
            {'description': 'Updated Tenant', 'shortName': 'NEW', 'primaryColor': '#ffcc00'},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['description'], 'Updated Tenant')
        self.assertEqual(response.data['shortName'], 'NEW')
        self.assertEqual(response.data['primaryColor'], '#ffcc00')
        tenant.refresh_from_db()
        self.assertEqual(
            (tenant.name, tenant.short_name, tenant.description, tenant.primary_color, tenant.secondary_color,
             tenant.logo_data),
            ('NEW', 'NEW', 'Updated Tenant', '#ffcc00', '#121212', PNG_LOGO),
        )

    def test_admin_can_delete_tenant_with_nothing_linked(self):
        self.authenticate(self.admin)

        response = self.client.delete(f'/api/user/tenants/?id={self.tenant_away.id}')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['name'], 'Away League')
        self.assertFalse(Tenant.objects.filter(id=self.tenant_away.id).exists())

    def assertDeleteBlocked(self):
        self.authenticate(self.admin)

        response = self.client.delete(f'/api/user/tenants/?id={self.tenant_away.id}')

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertTrue(Tenant.objects.filter(id=self.tenant_away.id).exists())

    def test_delete_tenant_blocked_when_it_has_members(self):
        self.user.tenants.add(self.tenant_away)

        self.assertDeleteBlocked()

    def test_delete_tenant_blocked_when_it_is_a_users_current_tenant(self):
        self.user.current_tenant = self.tenant_away
        self.user.save(update_fields=['current_tenant'])

        self.assertDeleteBlocked()
        self.user.refresh_from_db()
        self.assertEqual(self.user.current_tenant_id, self.tenant_away.id)

    def test_delete_tenant_blocked_when_it_has_a_course(self):
        course = Course.objects.create(display_name='Stops', category_id='SKATE')
        course.tenants.add(self.tenant_away)

        self.assertDeleteBlocked()

    def test_delete_tenant_blocked_when_it_has_a_test(self):
        test = Test.objects.create(display_name='Rules quiz')
        test.tenants.add(self.tenant_away)

        self.assertDeleteBlocked()

    def test_delete_tenant_blocked_when_it_has_a_game(self):
        game = Game.objects.create(start_date=timezone.make_aware(datetime(2026, 1, 1, 12, 0)))
        game.tenants.add(self.tenant_away)

        self.assertDeleteBlocked()

    def test_delete_tenant_blocked_when_it_owns_a_league(self):
        League.objects.create(display_name='Away Rollers', owner=self.tenant_away)

        self.assertDeleteBlocked()

    def test_tenant_branding_validation(self):
        self.authenticate(self.admin)
        too_large = 'data:image/png;base64,' + 'A' * (400_000 - len('data:image/png;base64,') + 1)
        just_fits = 'data:image/png;base64,' + 'A' * (400_000 - len('data:image/png;base64,'))
        cases = {
            'color not hex': ({'primaryColor': 'yellow'}, 'primaryColor'),
            'secondary color without hash': ({'secondaryColor': '121212'}, 'secondaryColor'),
            'short color': ({'primaryColor': '#fff'}, 'primaryColor'),
            'svg logo': ({'logoData': 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4='}, 'logoData'),
            'logo over 400000 characters': ({'logoData': too_large}, 'logoData'),
            'short name of 21 characters': ({'shortName': 'S' * 21}, 'shortName'),
            'duplicate name': ({'name': 'Away League'}, 'name'),
        }
        for label, (fields, bad_field) in cases.items():
            with self.subTest(label):
                payload = {'name': 'INVALID', 'description': 'Invalid', **fields}

                response = self.client.post('/api/user/tenants/', payload, format='json')

                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn(bad_field, response.data)
                self.assertFalse(Tenant.objects.filter(name='INVALID').exists())
                self.assertEqual(Tenant.objects.filter(name='Away League').count(), 1)

        with self.subTest('logo of exactly 400000 characters'):
            response = self.client.post('/api/user/tenants/', {'name': 'EDGE', 'description': 'Edge', 'logoData': just_fits}, format='json')
            self.assertEqual(response.status_code, status.HTTP_201_CREATED)

        with self.subTest('short name of 20 characters'):
            response = self.client.post(
                '/api/user/tenants/', {'name': 'EDGE2', 'description': 'Edge', 'shortName': 'S' * 20}, format='json')
            self.assertEqual(response.status_code, status.HTTP_201_CREATED)

    def test_logo_formats_png_jpeg_jpg_and_webp_are_accepted(self):
        self.authenticate(self.admin)
        for index, mime in enumerate(('png', 'jpeg', 'jpg', 'webp')):
            with self.subTest(mime):
                logo = f'data:image/{mime};base64,AAAA'

                response = self.client.post(
                    '/api/user/tenants/', {'name': f'LOGO{index}', 'description': 'Logo', 'logoData': logo}, format='json')

                self.assertEqual(response.status_code, status.HTTP_201_CREATED)
                self.assertEqual(Tenant.objects.get(name=f'LOGO{index}').logo_data, logo)


class UserTenantManagementTests(APITestCase):
    """Tests for tenant assignment and current tenant behavior."""

    def setUp(self):
        self.admin = User.objects.create_user(
            username='admin',
            password='testpass123',
            is_administrator=True,
        )
        self.user = User.objects.create_user(
            username='member',
            password='testpass123',
            is_skater=True,
        )
        self.tenant_home = Tenant.objects.get(name='Home League')
        self.tenant_away = Tenant.objects.create(name='Away League', description='Second league')

    def authenticate(self, user):
        self.client.force_authenticate(user=user)

    def test_admin_can_set_tenants_and_current_tenant(self):
        self.authenticate(self.admin)

        response = self.client.put(f'/api/user/users/?id={self.user.id}', {
            'tenantIds': [self.tenant_home.id, self.tenant_away.id],
            'currentTenantId': self.tenant_away.id,
        }, format='json')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(set(response.data['tenantIds']), {self.tenant_home.id, self.tenant_away.id})
        self.assertEqual(response.data['currentTenantId'], self.tenant_away.id)

        self.user.refresh_from_db()
        self.assertEqual(set(self.user.tenants.values_list('id', flat=True)), {self.tenant_home.id, self.tenant_away.id})
        self.assertEqual(self.user.current_tenant_id, self.tenant_away.id)

    def test_trainer_cannot_edit_or_delete_users(self):
        trainer = User.objects.create_user(username='trainer', is_trainer=True)
        trainer.tenants.add(self.tenant_home)
        trainer.current_tenant = self.tenant_home
        trainer.save(update_fields=['current_tenant'])
        self.user.tenants.set([self.tenant_home])
        self.authenticate(trainer)

        put_response = self.client.put(
            f'/api/user/users/?id={self.user.id}', {'administrator': True, 'tenantIds': []}, format='json')
        delete_response = self.client.delete(f'/api/user/users/?id={self.user.id}')

        self.assertEqual(put_response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(delete_response.status_code, status.HTTP_403_FORBIDDEN)
        self.user.refresh_from_db()
        self.assertFalse(self.user.is_administrator)
        self.assertEqual(set(self.user.tenants.values_list('id', flat=True)), {self.tenant_home.id})

    def test_users_list_is_refused_without_users_read(self):
        no_role = User.objects.create_user(username='no_role')
        bench = User.objects.create_user(username='bench', is_bench=True)
        for who in (self.user, bench, no_role):
            with self.subTest(user=who.username):
                self.authenticate(who)

                response = self.client.get('/api/user/users/')

                self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_users_endpoint_requires_sign_in(self):
        for method in ('get', 'put', 'delete'):
            with self.subTest(method=method):
                response = getattr(self.client, method)(f'/api/user/users/?id={self.user.id}')

                self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertTrue(User.objects.filter(id=self.user.id).exists())

    def test_admin_cannot_set_current_tenant_outside_memberships(self):
        self.authenticate(self.admin)

        response = self.client.put(f'/api/user/users/?id={self.user.id}', {
            'tenantIds': [self.tenant_home.id],
            'currentTenantId': self.tenant_away.id,
        }, format='json')

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('currentTenantId', response.data)
        self.user.refresh_from_db()
        self.assertEqual(self.user.tenants.count(), 0)
        self.assertIsNone(self.user.current_tenant_id)

    def test_admin_replacing_tenants_clears_current_tenant(self):
        self.user.tenants.set([self.tenant_home])
        self.user.current_tenant = self.tenant_home
        self.user.save(update_fields=['current_tenant'])
        self.authenticate(self.admin)

        response = self.client.put(f'/api/user/users/?id={self.user.id}', {
            'tenantIds': [self.tenant_away.id],
        }, format='json')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIsNone(response.data['currentTenantId'])

        self.user.refresh_from_db()
        self.assertIsNone(self.user.current_tenant_id)
        self.assertEqual(set(self.user.tenants.values_list('id', flat=True)), {self.tenant_away.id})

    def test_user_can_change_own_current_tenant(self):
        self.user.tenants.set([self.tenant_home, self.tenant_away])
        self.user.current_tenant = self.tenant_home
        self.user.save(update_fields=['current_tenant'])
        self.authenticate(self.user)

        response = self.client.post('/api/user/current/', {
            'currentTenantId': self.tenant_away.id,
        }, format='json')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['currentTenantId'], self.tenant_away.id)
        self.assertEqual(set(response.data['tenantIds']), {self.tenant_home.id, self.tenant_away.id})

    def test_user_cannot_change_own_tenant_memberships(self):
        self.user.tenants.set([self.tenant_home])
        self.authenticate(self.user)

        response = self.client.post('/api/user/current/', {
            'tenantIds': [self.tenant_home.id, self.tenant_away.id],
        }, format='json')

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('tenantIds', response.data)
        self.user.refresh_from_db()
        self.assertEqual(set(self.user.tenants.values_list('id', flat=True)), {self.tenant_home.id})
        self.assertIsNone(self.user.current_tenant_id)

    def test_user_cannot_set_unassigned_current_tenant(self):
        self.user.tenants.set([self.tenant_home])
        self.user.current_tenant = self.tenant_home
        self.user.save(update_fields=['current_tenant'])
        self.authenticate(self.user)

        response = self.client.post('/api/user/current/', {
            'currentTenantId': self.tenant_away.id,
        }, format='json')

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('currentTenantId', response.data)
        self.user.refresh_from_db()
        self.assertEqual(self.user.current_tenant_id, self.tenant_home.id)
        self.assertEqual(set(self.user.tenants.values_list('id', flat=True)), {self.tenant_home.id})


class DerbyNumberTests(APITestCase):
    """Users set their own derby number, which can differ between tenants."""

    def setUp(self):
        self.home = Tenant.objects.get(name='Home League')
        self.away = Tenant.objects.create(name='Away League', description='Second league')
        self.other = Tenant.objects.create(name='Other League', description='Not a member')
        self.user = User.objects.create_user(username='member', display_name='Member', is_skater=True)
        self.user.tenants.set([self.home, self.away])
        self.user.current_tenant = self.home
        self.user.save()
        self.client.force_authenticate(user=self.user)

    def save(self, derby_numbers, **data):
        return self.client.post('/api/user/current/', {'derbyNumbers': derby_numbers, **data}, format='json')

    def stored(self):
        numbers = self.client.get('/api/user/current/').json()['derbyNumbers']
        return numbers[str(self.home.id)], numbers[str(self.away.id)]

    def test_numbers_are_empty_at_first(self):
        self.assertEqual(self.stored(), ('', ''))

    def test_can_set_the_number_for_one_tenant(self):
        response = self.save({self.home.id: ' 007 '})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.json()['derbyNumbers'], {str(self.home.id): '007', str(self.away.id): ''})
        self.assertEqual(self.stored(), ('007', ''))

    def test_can_set_the_number_for_all_tenants_and_clear_it(self):
        self.save({self.home.id: '42', self.away.id: '42'})
        self.assertEqual(self.stored(), ('42', '42'))

        self.save({self.away.id: ''})
        self.assertEqual(self.stored(), ('42', ''))

    def test_profile_updates_without_numbers_keep_them(self):
        self.save({self.home.id: '42'})

        response = self.client.post('/api/user/current/', {'displayName': 'New Name'}, format='json')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['displayName'], 'New Name')
        self.assertEqual(self.stored(), ('42', ''))

    def test_other_members_keep_their_number(self):
        teammate = User.objects.create_user(username='teammate')
        teammate.tenants.add(self.home, through_defaults={'derby_number': '13'})

        response = self.save({self.home.id: '42'})

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(self.stored(), ('42', ''))
        self.assertEqual(teammate.user_tenants.get().derby_number, '13')

    def test_admin_changing_memberships_keeps_the_number(self):
        self.save({self.home.id: '42'})
        admin = User.objects.create_user(username='admin', is_administrator=True)
        self.client.force_authenticate(user=admin)

        response = self.client.put(f'/api/user/users/?id={self.user.id}', {
            'tenantIds': [self.home.id, self.other.id],
        }, format='json')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(
            set(self.user.tenants.values_list('id', flat=True)), {self.home.id, self.other.id})
        self.assertEqual(self.user.user_tenants.get(tenant=self.home).derby_number, '42')

    def test_invalid_numbers_are_refused_and_nothing_is_saved(self):
        for derby_numbers in (
            {self.home.id: '1', self.other.id: '1'},
            {self.home.id: '1', 'x': '1'},
            {self.home.id: 'x' * 21},
            {self.home.id: 1},
            {self.home.id: None},
            ['1'],
            '1',
        ):
            with self.subTest(derby_numbers=derby_numbers):
                response = self.save(derby_numbers, displayName='Changed')

                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn('derbyNumbers', response.data)
                self.assertEqual(self.stored(), ('', ''))
                self.user.refresh_from_db()
                self.assertEqual(self.user.display_name, 'Member')


class UserVisibilityTests(APITestCase):
    """Trainers see only people in their active tenant; accounts come from Keycloak sign-in."""

    def setUp(self):
        self.home = Tenant.objects.get(name='Home League')
        self.away = Tenant.objects.create(name='Away League', description='Second league')
        self.trainer = User.objects.create_user(username='trainer', is_trainer=True)
        self.trainer.tenants.add(self.home)
        self.trainer.current_tenant = self.home
        self.trainer.save()
        self.member = User.objects.create_user(username='member', is_skater=True)
        self.member.tenants.add(self.home)
        self.stranger = User.objects.create_user(username='stranger', is_skater=True)
        self.stranger.tenants.add(self.away)
        self.admin = User.objects.create_user(username='admin', is_administrator=True)

    def test_trainer_lists_only_active_tenant(self):
        self.client.force_authenticate(user=self.trainer)
        names = {u['username'] for u in self.client.get('/api/user/users/').data}
        self.assertEqual(names, {'trainer', 'member'})
        self.assertEqual(self.client.get(f'/api/user/users/?id={self.stranger.id}').status_code, 404)

    def test_trainer_cannot_look_up_another_tenants_user_by_username(self):
        self.client.force_authenticate(user=self.trainer)

        response = self.client.get('/api/user/users/?username=stranger')

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_trainer_can_look_up_a_user_of_the_active_tenant_by_id_and_username(self):
        self.client.force_authenticate(user=self.trainer)

        by_id = self.client.get(f'/api/user/users/?id={self.member.id}')
        by_username = self.client.get('/api/user/users/?username=member')

        self.assertEqual(by_id.status_code, status.HTTP_200_OK)
        self.assertEqual(by_id.data['id'], self.member.id)
        self.assertEqual(by_id.data['username'], 'member')
        self.assertEqual(by_username.status_code, status.HTTP_200_OK)
        self.assertEqual(by_username.data['id'], self.member.id)

    def test_trainer_without_active_tenant_sees_nobody(self):
        self.trainer.current_tenant = None
        self.trainer.save(update_fields=['current_tenant'])
        self.client.force_authenticate(user=self.trainer)

        listing = self.client.get('/api/user/users/')
        by_id = self.client.get(f'/api/user/users/?id={self.member.id}')

        self.assertEqual(listing.status_code, status.HTTP_200_OK)
        self.assertEqual(list(listing.data), [])
        self.assertEqual(by_id.status_code, status.HTTP_404_NOT_FOUND)

    def test_admin_lists_everyone(self):
        self.client.force_authenticate(user=self.admin)

        response = self.client.get('/api/user/users/')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual({u['username'] for u in response.data}, {'trainer', 'member', 'stranger', 'admin'})

    def test_users_cannot_be_created_through_the_api(self):
        self.client.force_authenticate(user=self.admin)

        response = self.client.post('/api/user/users/', {'username': 'x', 'displayName': 'X Y Z'}, format='json')

        self.assertEqual(response.status_code, status.HTTP_405_METHOD_NOT_ALLOWED)
        self.assertFalse(User.objects.filter(username='x').exists())

    def test_administrator_flag_is_ignored_when_editing_a_user(self):
        self.client.force_authenticate(user=self.admin)

        response = self.client.put(f'/api/user/users/?id={self.member.id}', {'administrator': True}, format='json')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertFalse(response.data['administrator'])
        self.member.refresh_from_db()
        self.assertFalse(self.member.is_administrator)
