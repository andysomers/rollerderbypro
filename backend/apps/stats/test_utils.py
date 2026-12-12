"""Shared fixtures for the stats tests (test_catalog.py, test_games_jams.py)."""
from rest_framework.test import APITestCase

from apps.users.models import Tenant, User

from .models import League, Team


class StatsAPITestCase(APITestCase):
    def setUp(self):
        self.tenant_home, _ = Tenant.objects.get_or_create(name='Home League')
        self.tenant_away, _ = Tenant.objects.get_or_create(name='Away League', defaults={'description': 'Second league'})

        self.user = User.objects.create_user(
            username='trainer',
            password='testpass123',
            display_name='Trainer',
            is_trainer=True,
        )
        self.user.tenants.add(self.tenant_home, self.tenant_away)
        self.user.current_tenant = self.tenant_home
        self.user.save(update_fields=['current_tenant'])

        self.readonly_user = User.objects.create_user(
            username='readonly',
            password='testpass123',
            display_name='Read Only User',
            is_skater=True,
        )
        self.readonly_user.tenants.add(self.tenant_home)
        self.readonly_user.current_tenant = self.tenant_home
        self.readonly_user.save(update_fields=['current_tenant'])

        self.client.force_authenticate(user=self.user)

        self.league = League.objects.create(display_name='League', owner=self.tenant_home)
        self.team1 = Team.objects.create(league=self.league, display_name='Team 1')
        self.team2 = Team.objects.create(league=self.league, display_name='Team 2')

    def set_token_for(self, user):
        self.client.force_authenticate(user=user)
