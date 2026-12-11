from rest_framework import status
from rest_framework.test import APITestCase

from .models import Tenant, User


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

    def test_non_admin_cannot_manage_tenants(self):
        self.authenticate(self.user)

        create_response = self.client.post('/api/user/tenants/', {
            'name': 'TMP',
            'description': 'Temporary',
        }, format='json')
        update_response = self.client.put(
            f'/api/user/tenants/?id={self.tenant_home.id}',
            {'description': 'Updated'},
            format='json',
        )
        delete_response = self.client.delete(f'/api/user/tenants/?id={self.tenant_home.id}')

        self.assertEqual(create_response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(update_response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(delete_response.status_code, status.HTTP_403_FORBIDDEN)

    def test_admin_can_crud_tenant(self):
        self.authenticate(self.admin)

        create_response = self.client.post('/api/user/tenants/', {
            'name': 'NEW',
            'shortName': 'NW',
            'description': 'New Tenant',
            'primaryColor': '#ffd000',
            'secondaryColor': '#121212',
            'logoData': 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR4nGNgYAAAAAMAASsJTYQAAAAASUVORK5CYII=',
        }, format='json')
        self.assertEqual(create_response.status_code, status.HTTP_201_CREATED)
        created_tenant_id = create_response.data['id']
        self.assertEqual(create_response.data['shortName'], 'NW')
        self.assertEqual(create_response.data['primaryColor'], '#ffd000')
        self.assertEqual(create_response.data['secondaryColor'], '#121212')
        self.assertTrue(create_response.data['logoData'].startswith('data:image/png;base64,'))

        update_response = self.client.put(
            f'/api/user/tenants/?id={created_tenant_id}',
            {
                'description': 'Updated Tenant',
                'shortName': 'NEW',
                'primaryColor': '#ffcc00',
            },
            format='json',
        )
        self.assertEqual(update_response.status_code, status.HTTP_200_OK)
        self.assertEqual(update_response.data['description'], 'Updated Tenant')
        self.assertEqual(update_response.data['shortName'], 'NEW')
        self.assertEqual(update_response.data['primaryColor'], '#ffcc00')

        delete_response = self.client.delete(f'/api/user/tenants/?id={created_tenant_id}')
        self.assertEqual(delete_response.status_code, status.HTTP_200_OK)
        self.assertFalse(Tenant.objects.filter(id=created_tenant_id).exists())

    def test_delete_tenant_blocked_when_assigned(self):
        self.user.tenants.add(self.tenant_home)
        self.user.current_tenant = self.tenant_home
        self.user.save(update_fields=['current_tenant'])
        self.authenticate(self.admin)

        response = self.client.delete(f'/api/user/tenants/?id={self.tenant_home.id}')

        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)

    def test_tenant_branding_validation(self):
        self.authenticate(self.admin)

        invalid_color = self.client.post('/api/user/tenants/', {
            'name': 'INVALID1',
            'description': 'Invalid color',
            'primaryColor': 'yellow',
        }, format='json')
        self.assertEqual(invalid_color.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('primaryColor', invalid_color.data)

        invalid_logo = self.client.post('/api/user/tenants/', {
            'name': 'INVALID2',
            'description': 'Invalid logo',
            'logoData': 'data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=',
        }, format='json')
        self.assertEqual(invalid_logo.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('logoData', invalid_logo.data)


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

    def test_admin_cannot_set_current_tenant_outside_memberships(self):
        self.authenticate(self.admin)

        response = self.client.put(f'/api/user/users/?id={self.user.id}', {
            'tenantIds': [self.tenant_home.id],
            'currentTenantId': self.tenant_away.id,
        }, format='json')

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('currentTenantId', response.data)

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

    def test_user_cannot_set_unassigned_current_tenant(self):
        self.user.tenants.set([self.tenant_home])
        self.authenticate(self.user)

        response = self.client.post('/api/user/current/', {
            'currentTenantId': self.tenant_away.id,
        }, format='json')

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('currentTenantId', response.data)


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
        self.client.post('/api/user/current/', {'displayName': 'New Name'}, format='json')
        self.assertEqual(self.stored(), ('42', ''))

    def test_other_members_keep_their_number(self):
        teammate = User.objects.create_user(username='teammate')
        teammate.tenants.add(self.home, through_defaults={'derby_number': '13'})

        self.save({self.home.id: '42'})

        self.assertEqual(teammate.user_tenants.get().derby_number, '13')

    def test_admin_changing_memberships_keeps_the_number(self):
        self.save({self.home.id: '42'})
        admin = User.objects.create_user(username='admin', is_administrator=True)
        self.client.force_authenticate(user=admin)

        self.client.put(f'/api/user/users/?id={self.user.id}', {
            'tenantIds': [self.home.id, self.other.id],
        }, format='json')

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

    def test_admin_lists_everyone(self):
        self.client.force_authenticate(user=self.admin)
        self.assertEqual(len(self.client.get('/api/user/users/').data), 4)

    def test_users_cannot_be_created_or_promoted_through_the_api(self):
        self.client.force_authenticate(user=self.admin)
        created = self.client.post('/api/user/users/', {'username': 'x', 'displayName': 'X Y Z'}, format='json')
        self.assertEqual(created.status_code, 405)
        self.client.put(f'/api/user/users/?id={self.member.id}', {'administrator': True}, format='json')
        self.member.refresh_from_db()
        self.assertFalse(self.member.is_administrator)
