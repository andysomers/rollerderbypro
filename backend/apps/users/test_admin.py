"""Administrator user deletion and tenant reads by id."""
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from .models import Tenant, User


class AdminUserDeleteAndTenantReadTests(APITestCase):
    def setUp(self):
        self.admin = User.objects.create_user(
            username='admin', password='testpass123', is_administrator=True)
        self.member = User.objects.create_user(
            username='member', password='testpass123', display_name='Member', is_skater=True)
        self.tenant_home = Tenant.objects.get(name='Home League')
        self.tenant_away = Tenant.objects.create(name='Away League', description='Second league')
        self.member.tenants.add(self.tenant_home)
        self.client.force_authenticate(user=self.admin)

    # --- DELETE /api/user/users/ ---

    def test_admin_deletes_a_user_and_gets_the_deleted_user_back(self):
        response = self.client.delete(f'/api/user/users/?id={self.member.id}&confirm=member')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['id'], self.member.id)
        self.assertEqual(response.data['username'], 'member')
        self.assertFalse(User.objects.filter(id=self.member.id).exists())
        self.assertTrue(User.objects.filter(id=self.admin.id).exists())
        self.assertTrue(Tenant.objects.filter(id=self.tenant_home.id).exists())

    def test_deleting_a_user_without_an_id_is_a_bad_request(self):
        response = self.client.delete('/api/user/users/')

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(User.objects.count(), 2)

    def test_deleting_an_unknown_user_is_not_found(self):
        response = self.client.delete('/api/user/users/?id=999999')

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(User.objects.count(), 2)

    # --- GET /api/user/tenants/?id= ---

    def test_tenant_is_readable_by_id(self):
        response = self.client.get(f'/api/user/tenants/?id={self.tenant_away.id}')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['id'], self.tenant_away.id)
        self.assertEqual(response.data['name'], 'Away League')
        self.assertEqual(response.data['description'], 'Second league')

    def test_non_admin_member_can_read_a_tenant_by_id(self):
        self.client.force_authenticate(user=self.member)

        response = self.client.get(f'/api/user/tenants/?id={self.tenant_home.id}')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['name'], 'Home League')

    def test_unknown_tenant_id_is_not_found(self):
        response = self.client.get('/api/user/tenants/?id=999999')

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_tenant_read_requires_sign_in(self):
        response = APIClient().get(f'/api/user/tenants/?id={self.tenant_home.id}')

        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
