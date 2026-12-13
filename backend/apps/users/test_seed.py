from io import StringIO

from django.core.management import call_command
from django.test import TestCase

from apps.courses.models import CourseSkill, CourseSkillUser
from apps.stats.models import Game, Jam, Skater, Team
from apps.users.models import User, UserTenant


class SeedDemoDataTests(TestCase):
    def seed(self):
        call_command('seed_demo_data', stdout=StringIO())

    def counts(self):
        return (User.objects.count(), Team.objects.count(), Skater.objects.count(), Game.objects.count(),
                Jam.objects.count(), CourseSkill.objects.count(), CourseSkillUser.objects.count())

    def test_seed_creates_a_realistic_set_and_a_second_run_changes_nothing(self):
        self.seed()
        first = self.counts()
        self.assertTrue(all(first), first)

        rosie = User.objects.get(username='demo.rosie')
        self.assertEqual(rosie.display_name, 'Rosie Riot')
        self.assertEqual(rosie.current_tenant.name, 'Home League')
        self.assertEqual(UserTenant.objects.get(user=rosie).derby_number, '17')

        game = Game.objects.get()
        self.assertEqual(game.jams.count(), 6)
        self.assertEqual(game.score_1, sum(j.team_1_score for j in game.jams.all()))
        self.assertEqual(game.score_2, sum(j.team_2_score for j in game.jams.all()))
        self.assertEqual(list(game.tenants.values_list('name', flat=True)), ['Home League'])
        # Contact courses are only for contact-safe skaters.
        self.assertFalse(CourseSkillUser.objects.filter(
            course_skill__course__is_contact_safe=True, user__is_contact_safe=False).exists())

        self.seed()
        self.assertEqual(self.counts(), first)
