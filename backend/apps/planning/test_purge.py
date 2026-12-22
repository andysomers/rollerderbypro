"""Planning: officials' email addresses are removed a set number of weeks after the event."""
import datetime
from io import StringIO
from unittest import mock

from django.core.management import call_command
from rest_framework import status

from . import purge
from .models import Official, OfficialApplication
from .test_officials import OfficialsTestCase
from .tests import BASE


class PurgeTest(OfficialsTestCase):
    def apply(self, event, name, email='x@example.com'):
        official = Official.objects.filter(event=event, derby_name=name).first() or Official.objects.create(event=event, derby_name=name)
        return OfficialApplication.objects.create(event=event, official=official, email=email, positions=['HR'], applies_so=True)

    def make_event_model(self, end, weeks=2, name='E'):
        from .models import Event
        return Event.objects.create(tenant=self.tenant_home, name=name, start_date=end, end_date=end, contact_retention_weeks=weeks)

    def test_emails_are_removed_after_the_retention_weeks_but_everything_else_stays(self):
        event = self.make_event_model(datetime.date(2026, 4, 12))
        application = self.apply(event, 'Ann')
        official = application.official
        official.cv_url = 'https://tinyurl.com/ann'
        official.save()
        application.cv_text = 'Jammer ref for years'
        application.save()

        self.assertEqual(purge.purge_expired_contacts(today=datetime.date(2026, 4, 26)), 0)  # exactly two weeks after: still kept
        self.assertEqual(purge.purge_expired_contacts(today=datetime.date(2026, 4, 27)), 1)
        application.refresh_from_db()
        self.assertEqual((application.email, application.cv_text, application.positions, application.applies_so), ('', '', ['HR'], True))
        official.refresh_from_db()
        self.assertEqual((official.derby_name, official.cv_url), ('Ann', 'https://tinyurl.com/ann'))

    def test_each_event_uses_its_own_retention_and_an_event_still_running_keeps_its_emails(self):
        short = self.make_event_model(datetime.date(2026, 4, 12), weeks=0, name='Short')
        long = self.make_event_model(datetime.date(2026, 4, 12), weeks=8, name='Long')
        running = self.make_event_model(datetime.date(2026, 5, 1), weeks=0, name='Running')
        for event in (short, long, running):
            self.apply(event, f'Official of {event.name}')
        self.assertEqual(purge.purge_expired_contacts(today=datetime.date(2026, 4, 20)), 1)
        self.assertEqual(sorted(OfficialApplication.objects.exclude(email='').values_list('event__name', flat=True)), ['Long', 'Running'])

    def test_dry_run_changes_nothing_and_the_command_reports_the_count(self):
        event = self.make_event_model(datetime.date(2020, 1, 1))
        self.apply(event, 'Ann')
        out = StringIO()
        call_command('purge_planning_contacts', '--dry-run', stdout=out)
        self.assertIn('Would remove 1', out.getvalue())
        self.assertEqual(OfficialApplication.objects.exclude(email='').count(), 1)
        out = StringIO()
        call_command('purge_planning_contacts', stdout=out)
        self.assertIn('Removed 1', out.getvalue())
        self.assertEqual(OfficialApplication.objects.exclude(email='').count(), 0)

    def test_listing_events_triggers_the_purge_at_most_once_an_hour(self):
        event = self.make_event_model(datetime.date(2020, 1, 1))
        self.apply(event, 'Ann')
        with mock.patch.object(purge, '_last_run', None):
            self.assertEqual(self.client.get(f'{BASE}/events/').status_code, status.HTTP_200_OK)
            self.assertEqual(OfficialApplication.objects.exclude(email='').count(), 0)
            self.apply(self.make_event_model(datetime.date(2020, 1, 2), name='Second'), 'Bob')
            self.client.get(f'{BASE}/events/')  # within the hour: skipped
            self.assertEqual(OfficialApplication.objects.exclude(email='').count(), 1)

    def test_no_email_is_stored_for_an_event_past_its_retention(self):
        from .models import Event
        old = Event.objects.create(tenant=self.tenant_home, name='Old', start_date=datetime.date(2020, 1, 1), end_date=datetime.date(2020, 1, 1))
        official = Official.objects.create(event=old, derby_name='Ann')
        response = self.client.post(f'{BASE}/applications/', {'eventId': old.id, 'officialId': official.id, 'email': 'a@b.c'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data['email'], '')


class DailySchedulerTest(PurgeTest):
    def test_the_scheduler_purges_expired_contacts_by_itself_and_only_runs_in_a_web_server(self):
        from . import apps as planning_apps
        application = self.apply(self.make_event_model(datetime.date(2020, 1, 1)), 'Ann')

        class StopLoop(Exception):
            pass

        with mock.patch('apps.planning.purge.time.sleep', side_effect=[None, StopLoop]), mock.patch('apps.planning.purge.close_old_connections') as close, \
                self.assertRaises(StopLoop):
            purge.daily_loop()
        self.assertEqual(close.call_count, 2)  # a connection the database server closed during the sleep is not reused
        application.refresh_from_db()
        self.assertEqual(application.email, '')
        self.assertFalse(planning_apps.serves_requests())  # the test runner is not a web server
        with mock.patch.object(planning_apps.sys, 'argv', ['/usr/local/bin/gunicorn', 'config.wsgi']):
            self.assertTrue(planning_apps.serves_requests())
