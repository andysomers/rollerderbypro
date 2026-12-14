from io import StringIO

from django.core.management import call_command
from django.test import TestCase
from rest_framework.test import APIClient

from apps.courses.models import CourseSkill, CourseSkillUser
from apps.stats.models import Game, Jam, Skater, Team
from apps.users.models import Tenant, User, UserTenant


class SeedDemoDataTests(TestCase):
    def seed(self):
        call_command('seed_demo_data', stdout=StringIO())

    def counts(self):
        return (Tenant.objects.count(), User.objects.count(), UserTenant.objects.count(), Team.objects.count(),
                Skater.objects.count(), Game.objects.count(), Jam.objects.count(),
                CourseSkill.objects.count(), CourseSkillUser.objects.count())

    def names(self, user, url, key='displayName'):
        client = APIClient()
        client.force_authenticate(user=user)
        response = client.get(url)
        self.assertEqual(response.status_code, 200, url)
        return sorted(item[key] for item in response.data)

    def test_seed_creates_three_leagues_and_a_second_run_changes_nothing(self):
        self.seed()
        first = self.counts()
        self.assertTrue(all(first), first)
        self.assertEqual(Tenant.objects.count(), 3)
        self.assertEqual(Game.objects.count(), 3)

        rosie = User.objects.get(username='demo.rosie')
        self.assertEqual(rosie.display_name, 'Rosie Riot')
        self.assertEqual(rosie.current_tenant.name, 'Home League')
        # Different derby number in each league she belongs to.
        self.assertEqual(
            dict(UserTenant.objects.filter(user=rosie).values_list('tenant__name', 'derby_number')),
            {'Home League': '17', 'Harbour Rollers': '117'})
        sam = User.objects.get(username='demo.sam')
        self.assertEqual(sam.tenants.count(), 3)

        for game in Game.objects.all():
            self.assertEqual(game.jams.count(), 6)
            self.assertEqual(game.score_1, sum(j.team_1_score for j in game.jams.all()))
            self.assertEqual(game.tenants.count(), 1)
        # Contact courses are only for contact-safe skaters.
        self.assertFalse(CourseSkillUser.objects.filter(
            course_skill__course__is_contact_safe=True, user__is_contact_safe=False).exists())

        self.seed()
        self.assertEqual(self.counts(), first)

    def test_each_league_only_sees_its_own_data_and_a_multi_league_user_can_switch(self):
        self.seed()
        rosie = User.objects.get(username='demo.rosie')
        harbour = Tenant.objects.get(name='Harbour Rollers')
        mountain_coach = User.objects.get(username='demo.mountain.coach')

        home_leagues = self.names(rosie, '/api/stats/leagues/')
        self.assertEqual(home_leagues, ['Demo Derby Dolls', 'Demo Home Rollers'])
        home_courses = self.names(rosie, '/api/courses/courses/')
        self.assertTrue(home_courses and not any('Harbour' in n or 'Mountain' in n for n in home_courses))
        self.assertEqual(len(self.names(rosie, '/api/stats/games/', 'location')), 1)

        # Switching league shows the other league's data and nothing of Home League.
        rosie.current_tenant = harbour
        rosie.save(update_fields=['current_tenant'])
        self.assertEqual(self.names(rosie, '/api/stats/leagues/'), ['Demo Dockside Dames', 'Demo Harbour Rollers'])
        self.assertEqual(self.names(rosie, '/api/stats/games/', 'location'), ['Harbour Hall'])
        self.assertTrue(all('Harbour' in n for n in self.names(rosie, '/api/courses/courses/')))

        self.assertEqual(self.names(mountain_coach, '/api/stats/games/', 'location'), ['Summit Gym'])
