"""The migration that ended the league-wide official pool: shared officials are split per event."""
from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import TransactionTestCase


class OfficialsPerEventMigrationTest(TransactionTestCase):
    before = [('planning', '0009_event_time_zone')]
    after = [('planning', '0010_official_per_event')]

    def migrate(self, targets):
        executor = MigrationExecutor(connection)
        executor.migrate(targets)
        return executor.loader.project_state(targets).apps

    def tearDown(self):
        self.migrate(MigrationExecutor(connection).loader.graph.leaf_nodes())

    def test_a_shared_official_gets_one_copy_per_event_and_unused_ones_go(self):
        apps = self.migrate(self.before)
        Tenant, Event = apps.get_model('users', 'Tenant'), apps.get_model('planning', 'Event')
        Official, Application = apps.get_model('planning', 'Official'), apps.get_model('planning', 'OfficialApplication')
        Game, Assignment = apps.get_model('planning', 'PlannedGame'), apps.get_model('planning', 'CrewAssignment')
        GameCrew = apps.get_model('planning', 'GameCrew')
        tenant = Tenant.objects.create(name='Migration League')
        spring = Event.objects.create(tenant=tenant, name='Spring', start_date='2026-04-12', end_date='2026-04-12')
        autumn = Event.objects.create(tenant=tenant, name='Autumn', start_date='2026-10-12', end_date='2026-10-12')
        ann = Official.objects.create(tenant=tenant, derby_name='Ann', cv_url='https://example.com/cv')
        unused = Official.objects.create(tenant=tenant, derby_name='Unused')
        Application.objects.create(event=spring, official=ann)
        Application.objects.create(event=autumn, official=ann)
        game = Game.objects.create(event=autumn, start_time='2026-10-12T10:00:00Z')
        Assignment.objects.create(game=game, official=ann, position='HR')
        GameCrew.objects.create(game=game, pins=[{'position': 'HR', 'slot': 1, 'officialId': ann.id}])

        apps = self.migrate(self.after)
        Official, Application = apps.get_model('planning', 'Official'), apps.get_model('planning', 'OfficialApplication')
        Assignment, GameCrew = apps.get_model('planning', 'CrewAssignment'), apps.get_model('planning', 'GameCrew')
        self.assertFalse(Official.objects.filter(pk=unused.pk).exists())
        copies = {o.event_id: o for o in Official.objects.filter(derby_name='Ann')}
        self.assertEqual(set(copies), {spring.pk, autumn.pk})
        self.assertEqual({o.cv_url for o in copies.values()}, {'https://example.com/cv'})
        for event_id, official in copies.items():
            self.assertEqual(Application.objects.get(event_id=event_id).official_id, official.pk)
        self.assertEqual(Assignment.objects.get().official_id, copies[autumn.pk].pk)
        self.assertEqual(GameCrew.objects.get().pins[0]['officialId'], copies[autumn.pk].pk)
