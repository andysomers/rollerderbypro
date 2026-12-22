"""Planning: the officials of an event, applications and game crews (skating and non-skating officials are never mixed)."""
from unittest import mock

from rest_framework import status

from apps.users.scopes import Scope

from .models import Official
from .tests import BASE, PlanningTestCase


class OfficialsTestCase(PlanningTestCase):
    def make_official(self, name, **extra):
        """An official of the given event (eventId), else of the event made last (one is made when there is none yet)."""
        event_id = extra.pop('eventId', None) or getattr(self, 'last_event_id', None) or self.make_event()['id']
        response = self.client.post(f'{BASE}/officials/', {'derbyName': name, 'eventId': event_id, **extra}, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        return response.data

    def make_game(self):
        event = self.make_event()
        game = self.client.post(f'{BASE}/games/', {'eventId': event['id'], 'startTime': '2026-04-12T10:00:00Z'}, format='json')
        return event, game.data

    def assign(self, game_id, official_id, position, **extra):
        return self.client.post(f'{BASE}/crew/', {'gameId': game_id, 'officialId': official_id, 'position': position, **extra}, format='json')


class EventOfficialsTest(OfficialsTestCase):
    def test_officials_belong_to_one_event_and_derby_names_are_unique_per_event_ignoring_case(self):
        spring, autumn = self.make_event('Spring'), self.make_event('Autumn')
        official = self.make_official('Danio  Rerio', eventId=spring['id'], pronouns='They/them', cvUrl='https://example.com/cv')
        self.assertEqual(official['derbyName'], 'Danio Rerio')
        duplicate = self.client.post(f'{BASE}/officials/', {'derbyName': 'danio rerio', 'eventId': spring['id']}, format='json')
        self.assertEqual(duplicate.status_code, status.HTTP_400_BAD_REQUEST)

        # The same person in another event is a separate record, and each event lists only its own officials.
        other = self.make_official('Danio Rerio', eventId=autumn['id'])
        self.assertNotEqual(other['id'], official['id'])
        self.assertEqual([o['id'] for o in self.client.get(f'{BASE}/officials/?eventId={spring["id"]}').data], [official['id']])
        self.assertEqual([o['id'] for o in self.client.get(f'{BASE}/officials/?eventId={autumn["id"]}').data], [other['id']])
        moved = self.client.put(f'{BASE}/officials/?id={official["id"]}', {'eventId': autumn['id']}, format='json')
        self.assertEqual(moved.status_code, status.HTTP_400_BAD_REQUEST)

        self.user.current_tenant = self.tenant_away
        self.user.save()
        self.assertEqual(self.client.get(f'{BASE}/officials/').data, [])

    def test_an_official_of_another_event_cannot_be_put_in_a_crew_or_role_or_application(self):
        spring, autumn = self.make_event('Spring'), self.make_event('Autumn')
        game = self.client.post(f'{BASE}/games/', {'eventId': spring['id'], 'startTime': '2026-04-12T10:00:00Z'}, format='json').data
        stranger = self.make_official('Quagga', eventId=autumn['id'])
        self.assertEqual(self.assign(game['id'], stranger['id'], 'HR').status_code, status.HTTP_400_BAD_REQUEST)
        application = {'eventId': spring['id'], 'officialId': stranger['id'], 'appliesSo': True}
        self.assertEqual(self.client.post(f'{BASE}/applications/', application, format='json').status_code, status.HTTP_400_BAD_REQUEST)
        role = {'eventId': spring['id'], 'role': 'THREF', 'officialId': stranger['id']}
        self.assertEqual(self.client.post(f'{BASE}/event-roles/', role, format='json').status_code, status.HTTP_400_BAD_REQUEST)

    def test_hand_edits_are_remembered_so_that_imports_leave_them_alone(self):
        official = self.make_official('Quagga')
        self.client.put(f'{BASE}/officials/?id={official["id"]}', {'pronouns': 'He/him'}, format='json')
        self.assertEqual(Official.objects.get(id=official['id']).manual_fields, ['pronouns'])
        self.client.put(f'{BASE}/officials/?id={official["id"]}', {'leagueName': 'ARD'}, format='json')
        self.assertEqual(Official.objects.get(id=official['id']).manual_fields, ['league_name', 'pronouns'])

    def test_positions_list_has_skating_and_non_skating_kinds(self):
        kinds = {p['code']: p['kind'] for p in self.client.get(f'{BASE}/positions/').data}
        self.assertEqual((kinds['HR'], kinds['JT'], kinds['ALT'], kinds['ALTN']), ('so', 'nso', 'so', 'nso'))
        self.assertNotIn('STATS', kinds)  # an event role, not a place on a game crew

    def test_positions_list_says_how_many_places_each_position_has_in_a_game(self):
        slots = {p['code']: p['slots'] for p in self.client.get(f'{BASE}/positions/').data}
        self.assertEqual((slots['HR'], slots['OPR'], slots['PLT'], slots['ALTN']), (1, 3, 2, 1))

    def test_application_keeps_positions_and_rejects_unknown_ones_and_double_applications(self):
        event = self.make_event()
        official = self.make_official('Quagga')
        body = {'eventId': event['id'], 'officialId': official['id'], 'appliesNso': True, 'positions': ['HNSO', 'JT', 'JT'], 'email': 'q@example.com'}
        created = self.client.post(f'{BASE}/applications/', body, format='json')
        self.assertEqual(created.status_code, status.HTTP_201_CREATED, created.data)
        self.assertEqual(created.data['positions'], ['HNSO', 'JT'])
        self.assertEqual(self.client.post(f'{BASE}/applications/', body, format='json').status_code, status.HTTP_400_BAD_REQUEST)
        other = self.make_official('Spicy Boy')
        bad = self.client.post(f'{BASE}/applications/', {**body, 'officialId': other['id'], 'positions': ['NOPE']}, format='json')
        self.assertEqual(bad.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(len(self.client.get(f'{BASE}/applications/?eventId={event["id"]}').data), 1)

    def test_a_view_only_organiser_does_not_see_the_applicants_email(self):
        event = self.make_event()
        official = self.make_official('Quagga')
        self.client.post(f'{BASE}/applications/', {'eventId': event['id'], 'officialId': official['id'], 'appliesNso': True, 'email': 'q@example.com'}, format='json')
        url = f'{BASE}/applications/?eventId={event["id"]}'
        self.assertEqual(self.client.get(url).data[0]['email'], 'q@example.com')
        with mock.patch('apps.planning.views.get_scopes_for_user', return_value=[Scope.PLANNING_READ]):
            self.assertEqual(self.client.get(url).data[0]['email'], '')


class CrewTest(OfficialsTestCase):
    def test_official_holds_one_position_per_game_except_a_head_who_may_add_one_more(self):
        _, game = self.make_game()
        quokka, wren, otter = (self.make_official(n) for n in ('Quokka', 'Wren', 'Otter'))
        for official, position in ((quokka, 'HNSO'), (quokka, 'PW'), (wren, 'JT')):
            response = self.assign(game['id'], official['id'], position)
            self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        # a head holds at most one other position
        third = self.assign(game['id'], quokka['id'], 'SK')
        self.assertEqual(third.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('one position per game', third.data['position'][0])
        # a non-head cannot take a second position, not even the same one in another slot
        self.assertEqual(self.assign(game['id'], wren['id'], 'PBM').status_code, status.HTTP_400_BAD_REQUEST)
        # two non-heads cannot be combined, but a head with an SO position can (HR + IPR)
        self.assertEqual(self.assign(game['id'], otter['id'], 'IPR').status_code, status.HTTP_201_CREATED)
        self.assertEqual(self.assign(game['id'], otter['id'], 'HR').status_code, status.HTTP_201_CREATED)
        self.assertEqual(self.assign(game['id'], otter['id'], 'OPR').status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(self.assign(game['id'], otter['id'], 'IPR', slot=2).status_code, status.HTTP_400_BAD_REQUEST)

    def test_official_cannot_be_skating_and_non_skating_in_the_same_game(self):
        _, game = self.make_game()
        official = self.make_official('Johnny Z. Bravo')
        self.assign(game['id'], official['id'], 'HR')
        response = self.assign(game['id'], official['id'], 'JT')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('Johnny Z. Bravo', response.data['position'][0])
        self.assertIn('non-skating', response.data['position'][0])
        # Another game is a fresh start.
        second = self.client.post(f'{BASE}/games/', {'eventId': game['eventId'], 'startTime': '2026-04-12T12:00:00Z'}, format='json').data
        self.assertEqual(self.assign(second['id'], official['id'], 'JT').status_code, status.HTTP_201_CREATED)

    def test_changing_a_position_is_checked_too_and_the_same_position_cannot_repeat(self):
        _, game = self.make_game()
        official = self.make_official('Denial')
        first = self.assign(game['id'], official['id'], 'HR').data
        self.assertEqual(self.assign(game['id'], official['id'], 'HR').status_code, status.HTTP_400_BAD_REQUEST)
        second = self.assign(game['id'], official['id'], 'IPR').data
        move = self.client.put(f'{BASE}/crew/?id={second["id"]}', {'position': 'SBO', 'version': second['version']}, format='json')
        self.assertEqual(move.status_code, status.HTTP_400_BAD_REQUEST)
        # HR + IPR is fine, but moving the head place to JR would leave two non-head positions
        self.assertEqual(self.client.put(f'{BASE}/crew/?id={first["id"]}', {'position': 'JR', 'version': first['version']}, format='json').status_code, status.HTTP_400_BAD_REQUEST)

    def test_crew_can_be_filled_with_a_name_only_and_keeps_names_when_the_official_is_deleted(self):
        _, game = self.make_game()
        named = self.client.post(f'{BASE}/crew/', {'gameId': game['id'], 'position': 'SK', 'officialName': 'Guest', 'pronouns': 'She/her'}, format='json')
        self.assertEqual(named.status_code, status.HTTP_201_CREATED, named.data)
        self.assertEqual(self.client.post(f'{BASE}/crew/', {'gameId': game['id'], 'position': 'SK'}, format='json').status_code, 400)

        official = self.make_official('Mater Cry', pronouns='She/her')
        assigned = self.assign(game['id'], official['id'], 'SK').data
        self.assertEqual(assigned['pronouns'], 'She/her')
        self.client.delete(f'{BASE}/officials/?id={official["id"]}')
        kept = self.client.get(f'{BASE}/crew/?id={assigned["id"]}').data
        self.assertEqual((kept['officialId'], kept['officialName']), (None, 'Mater Cry'))

    def test_crew_of_another_league_is_out_of_reach(self):
        _, game = self.make_game()
        official = self.make_official('Denial')
        self.user.current_tenant = self.tenant_away
        self.user.save()
        self.assertEqual(self.assign(game['id'], official['id'], 'HR').status_code, status.HTTP_400_BAD_REQUEST)

    def test_other_leagues_get_no_hints_through_validation_errors(self):
        _, game = self.make_game()
        official = self.make_official('Denial')
        self.assign(game['id'], official['id'], 'HR')
        self.user.current_tenant = self.tenant_away
        self.user.save()
        response = self.assign(game['id'], official['id'], 'JT')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertNotIn('Denial', str(response.data))

    def test_editing_a_crew_entry_keeps_hand_edited_name_and_pronouns(self):
        _, game = self.make_game()
        official = self.make_official('Denial', pronouns='He/him')
        entry = self.assign(game['id'], official['id'], 'HR', officialName='Mr Denial', pronouns='They/them').data
        moved = self.client.put(f'{BASE}/crew/?id={entry["id"]}', {'position': 'IPR', 'version': entry['version']}, format='json')
        self.assertEqual((moved.data['officialName'], moved.data['pronouns']), ('Mr Denial', 'They/them'))

    def test_name_only_entries_cannot_repeat_a_position(self):
        _, game = self.make_game()
        body = {'gameId': game['id'], 'position': 'SK', 'officialName': 'Guest'}
        self.assertEqual(self.client.post(f'{BASE}/crew/', body, format='json').status_code, status.HTTP_201_CREATED)
        self.assertEqual(self.client.post(f'{BASE}/crew/', body, format='json').status_code, status.HTTP_400_BAD_REQUEST)

    def test_an_application_for_the_other_kind_of_position_is_kept_with_a_warning_and_counts_for_both(self):
        event = self.make_event()
        official = self.make_official('Quagga')
        body = {'eventId': event['id'], 'officialId': official['id'], 'appliesNso': True, 'positions': ['HR', 'JT']}
        response = self.client.post(f'{BASE}/applications/', body, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertTrue(response.data['appliesSo'] and response.data['appliesNso'])
        self.assertIn('skating', response.data['warnings'][0])

    def test_saving_an_official_unchanged_does_not_count_as_a_hand_edit(self):
        official = self.make_official('Quagga', pronouns='He/him')
        self.client.put(f'{BASE}/officials/?id={official["id"]}', {'derbyName': 'Quagga', 'pronouns': 'He/him', 'notes': 'x'}, format='json')
        self.assertEqual(Official.objects.get(id=official['id']).manual_fields, [])

    def test_name_only_entries_also_cannot_mix_skating_and_non_skating(self):
        _, game = self.make_game()
        self.client.post(f'{BASE}/crew/', {'gameId': game['id'], 'position': 'HR', 'officialName': 'Jane'}, format='json')
        response = self.client.post(f'{BASE}/crew/', {'gameId': game['id'], 'position': 'SK', 'officialName': 'jane'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('non-skating', response.data['position'][0])
