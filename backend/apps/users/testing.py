"""Shared helpers for the *_actions permission tests.

The *_actions endpoints tell the frontend which edit/delete buttons to show.
Every app checks them against the same cast of users, built here.
"""
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from apps.users.models import Tenant, User


def make_user(username, tenant=None, tenants=(), **roles):
    """A user who belongs to `tenants` and has `tenant` as the active league."""
    user = User.objects.create_user(username=username, password='testpass123', display_name=username, **roles)
    members = set(tenants) | ({tenant} if tenant else set())
    if members:
        user.tenants.add(*members)
    if tenant:
        user.current_tenant = tenant
        user.save(update_fields=['current_tenant'])
    return user


class ActionsAPITestCase(APITestCase):
    """Roles used by every *_actions test.

    - admin: administrator, active in the home league
    - trainer, bench, skater: members of the home league with that role
    - outsider: a trainer whose active league is a different one
    - no_role: a member of the home league without any role
    - anonymous: not signed in
    """

    def setUp(self):
        self.home, _ = Tenant.objects.get_or_create(name='Home League')
        self.away, _ = Tenant.objects.get_or_create(name='Away League', defaults={'description': 'Other league'})

        self.admin = make_user('admin', self.home, is_administrator=True)
        self.trainer = make_user('trainer', self.home, is_trainer=True)
        self.bench = make_user('bench', self.home, is_bench=True)
        self.skater = make_user('skater', self.home, is_skater=True)
        self.outsider = make_user('outsider', self.away, is_trainer=True)
        self.no_role = make_user('no_role', self.home)

    def actions(self, user, url):
        """GET an actions url as `user` (None for anonymous); return (status code, data)."""
        client = APIClient()
        if user is not None:
            client.force_authenticate(user=user)
        response = client.get(url)
        return response.status_code, response.data

    def assertActions(self, url, expected):
        """`expected` maps each user (None for anonymous) to a list of actions or a status code."""
        for user, want in expected.items():
            name = user.username if user else 'anonymous'
            with self.subTest(user=name, url=url):
                code, data = self.actions(user, url)
                if isinstance(want, int):
                    self.assertEqual(code, want)
                else:
                    self.assertEqual(code, status.HTTP_200_OK)
                    self.assertEqual(sorted(data), sorted(want))
