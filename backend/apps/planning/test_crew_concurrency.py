"""Planning: several crew heads working at the same time, and applications that are withdrawn or not considered."""
from rest_framework import status
from rest_framework.test import APIClient

from apps.users.models import User

from .models import CrewAssignment
from .test_officials import OfficialsTestCase
from .tests import BASE


class TwoCrewHeadsTest(OfficialsTestCase):
    def setUp(self):
        super().setUp()
        self.event, self.game = self.make_game()
        self.other_user = User.objects.create_user(username='head2', password='x', display_name='Second Head', is_trainer=True)
        self.other_user.tenants.add(self.tenant_home)
        self.other_user.current_tenant = self.tenant_home
        self.other_user.save()
        self.other = APIClient()
        self.other.force_authenticate(user=self.other_user)
        self.ann = self.make_official('Ann')
        self.bob = self.make_official('Bob')

    def add(self, client, official, position, **extra):
        return client.post(f'{BASE}/crew/', {'gameId': self.game['id'], 'officialId': official['id'], 'position': position, **extra}, format='json')

    def test_places_are_filled_one_by_one_and_run_out(self):
        first = self.add(self.client, self.ann, 'JR')
        second = self.add(self.other, self.bob, 'JR')
        self.assertEqual((first.data['slot'], second.data['slot']), (1, 2))
        third = self.add(self.client, self.make_official('Cy'), 'JR')
        self.assertEqual(third.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('filled', str(third.data))

    def test_two_heads_asking_for_the_same_place_cannot_both_get_it(self):
        self.assertEqual(self.add(self.client, self.ann, 'HR', slot=1).status_code, status.HTTP_201_CREATED)
        clash = self.add(self.other, self.bob, 'HR', slot=1)
        self.assertEqual(clash.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(CrewAssignment.objects.filter(position='HR').count(), 1)

    def test_the_database_refuses_a_place_filled_twice_even_if_the_checks_are_bypassed(self):
        from django.db import IntegrityError, transaction
        self.add(self.client, self.ann, 'HR')
        with self.assertRaises(IntegrityError), transaction.atomic():
            CrewAssignment.objects.create(game_id=self.game['id'], position='HR', slot=1, official_name='Someone')

    def test_a_stale_edit_gets_a_conflict_message_instead_of_overwriting(self):
        entry = self.add(self.client, self.ann, 'JR').data
        # Head two moves Ann to IPR.
        done = self.other.put(f'{BASE}/crew/?id={entry["id"]}', {'position': 'IPR', 'version': entry['version']}, format='json')
        self.assertEqual((done.status_code, done.data['version'], done.data['updatedBy']), (200, entry['version'] + 1, 'Second Head'))
        # Head one still has the old version and tries to change the pronouns.
        stale = self.client.put(f'{BASE}/crew/?id={entry["id"]}', {'pronouns': 'x', 'version': entry['version']}, format='json')
        self.assertEqual(stale.status_code, status.HTTP_409_CONFLICT)
        self.assertIn('Second Head', stale.data['message'])
        self.assertEqual(stale.data['current']['position'], 'IPR')
        self.assertEqual(CrewAssignment.objects.get(id=entry['id']).pronouns, '')
        # With the current version it works.
        fresh = self.client.put(f'{BASE}/crew/?id={entry["id"]}', {'pronouns': 'x', 'version': done.data['version']}, format='json')
        self.assertEqual(fresh.status_code, status.HTTP_200_OK)

    def test_an_edit_without_a_version_is_refused_and_a_stale_delete_does_not_remove(self):
        entry = self.add(self.client, self.ann, 'HR').data
        self.assertEqual(self.client.put(f'{BASE}/crew/?id={entry["id"]}', {'pronouns': 'x'}, format='json').status_code, 400)
        self.other.put(f'{BASE}/crew/?id={entry["id"]}', {'pronouns': 'they', 'version': 1}, format='json')
        stale = self.client.delete(f'{BASE}/crew/?id={entry["id"]}&version=1')
        self.assertEqual(stale.status_code, status.HTTP_409_CONFLICT)
        self.assertTrue(CrewAssignment.objects.filter(id=entry['id']).exists())
        self.assertEqual(self.client.delete(f'{BASE}/crew/?id={entry["id"]}&version=2').status_code, status.HTTP_204_NO_CONTENT)

    def test_a_freed_place_can_be_taken_by_the_other_head_and_moving_takes_the_next_free_place(self):
        jr1 = self.add(self.client, self.ann, 'JR').data
        self.add(self.client, self.bob, 'JR')
        self.assertEqual(self.other.delete(f'{BASE}/crew/?id={jr1["id"]}').status_code, status.HTTP_204_NO_CONTENT)
        cy = self.add(self.other, self.make_official('Cy'), 'JR')
        self.assertEqual(cy.data['slot'], 1)
        self.assertEqual(self.client.delete(f'{BASE}/crew/?id={cy.data["id"]}').status_code, 204)

    def test_everyone_sees_who_changed_what(self):
        entry = self.add(self.client, self.ann, 'HR').data
        self.other.put(f'{BASE}/crew/?id={entry["id"]}', {'pronouns': 'x', 'version': 1}, format='json')
        self.other.delete(f'{BASE}/crew/?id={entry["id"]}')
        changes = self.client.get(f'{BASE}/crew/changes/?gameId={self.game["id"]}').data
        self.assertEqual([(c['by'], c['text'].split()[0]) for c in changes], [('Trainer', 'added'), ('Second Head', 'changed'), ('Second Head', 'removed')])
        later = self.client.get(f'{BASE}/crew/changes/?gameId={self.game["id"]}&after={changes[1]["id"]}').data
        self.assertEqual(len(later), 1)

    def test_a_long_gap_is_caught_up_from_the_oldest_change_and_odd_ids_are_not_found(self):
        from .models import CrewChange, PlannedGame
        game = PlannedGame.objects.get(id=self.game['id'])
        ids = [CrewChange.objects.create(game=game, by_name='Trainer', text=f'change {n}').id for n in range(60)]
        first = self.client.get(f'{BASE}/crew/changes/?gameId={game.id}&after={ids[4]}').data
        self.assertEqual([c['id'] for c in first], ids[5:55])
        entry = self.add(self.client, self.ann, 'HR').data
        self.assertEqual(self.client.delete(f'{BASE}/crew/?id={entry["id"]}&version=\u00b2').status_code, 400)
        self.assertEqual(self.client.get(f'{BASE}/crew/?id={10**30}').status_code, 404)


class ApplicationStatusTest(OfficialsTestCase):
    def setUp(self):
        super().setUp()
        self.event, self.game = self.make_game()
        self.ann = self.make_official('Ann')
        body = {'eventId': self.event['id'], 'officialId': self.ann['id'], 'appliesSo': True, 'positions': ['HR']}
        self.application = self.client.post(f'{BASE}/applications/', body, format='json').data

    def set_status(self, value, note=''):
        return self.client.put(f'{BASE}/applications/?id={self.application["id"]}', {'status': value, 'statusNote': note}, format='json')

    def test_applications_start_active_and_can_be_withdrawn_or_excluded_with_a_reason(self):
        self.assertEqual(self.application['status'], 'active')
        withdrawn = self.set_status('withdrawn', 'Injured')
        self.assertEqual((withdrawn.data['status'], withdrawn.data['statusNote']), ('withdrawn', 'Injured'))
        self.assertEqual(self.set_status('not-considered').data['status'], 'not-considered')
        self.assertEqual(self.set_status('bogus').status_code, status.HTTP_400_BAD_REQUEST)
        # They stay in the list.
        self.assertEqual(len(self.client.get(f'{BASE}/applications/?eventId={self.event["id"]}').data), 1)

    def test_a_withdrawn_or_excluded_applicant_cannot_be_put_in_a_crew(self):
        self.set_status('withdrawn', 'Injured')
        response = self.client.post(f'{BASE}/crew/', {'gameId': self.game['id'], 'officialId': self.ann['id'], 'position': 'HR'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('withdrew', str(response.data))
        self.assertIn('Injured', str(response.data))
        self.set_status('active')
        self.assertEqual(self.client.post(f'{BASE}/crew/', {'gameId': self.game['id'], 'officialId': self.ann['id'], 'position': 'HR'}, format='json').status_code, 201)

    def test_withdrawing_someone_already_in_a_crew_keeps_the_place_and_warns_through_the_crew_count(self):
        self.client.post(f'{BASE}/crew/', {'gameId': self.game['id'], 'officialId': self.ann['id'], 'position': 'HR'}, format='json')
        response = self.set_status('withdrawn')
        self.assertEqual((response.status_code, response.data['crewCount']), (200, 1))
        self.assertEqual(CrewAssignment.objects.count(), 1)
