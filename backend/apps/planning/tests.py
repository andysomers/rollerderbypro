"""Planning: events, games, charters and rosters, scoping, and that tracked data is never touched."""
from django.utils import timezone
from rest_framework import status

from apps.stats.models import Game, Skater
from apps.stats.test_utils import StatsAPITestCase

from .models import Charter, CharterSkater, Event, PlannedGame

BASE = '/api/planning'


class PlanningTestCase(StatsAPITestCase):
    def make_event(self, name='Spring Triple Header'):
        today = timezone.localdate().isoformat()  # a running event: its officials' emails are still kept
        response = self.client.post(f'{BASE}/events/', {
            'name': name, 'startDate': today, 'endDate': today, 'venue': 'Sporthal Kiel'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.last_event_id = response.data['id']
        return response.data

    def make_charter(self, event_id, team_name):
        response = self.client.post(f'{BASE}/charters/', {'eventId': event_id, 'teamName': team_name}, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        return response.data

    def add_skater(self, charter_id, name, number):
        return self.client.post(f'{BASE}/charter-skaters/', {
            'charterId': charter_id, 'derbyName': name, 'derbyNumber': number}, format='json')


class EventAndGameTest(PlanningTestCase):
    def test_event_is_created_for_the_active_league_and_listed_only_there(self):
        event = self.make_event()
        self.assertEqual(Event.objects.get(id=event['id']).tenant_id, self.tenant_home.id)
        self.assertEqual(event['contactRetentionWeeks'], 2)

        self.assertEqual(len(self.client.get(f'{BASE}/events/').data), 1)
        self.user.current_tenant = self.tenant_away
        self.user.save()
        self.assertEqual(self.client.get(f'{BASE}/events/').data, [])
        self.assertEqual(self.client.get(f'{BASE}/events/?id={event["id"]}').status_code, status.HTTP_404_NOT_FOUND)

    def test_event_end_cannot_be_before_start(self):
        response = self.client.post(f'{BASE}/events/', {'name': 'X', 'startDate': '2026-04-12', 'endDate': '2026-04-11'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('endDate', response.data)

    def test_event_is_renamed_and_deleted_with_its_plan(self):
        event = self.make_event()
        renamed = self.client.put(f'{BASE}/events/?id={event["id"]}', {'name': 'Renamed'}, format='json')
        self.assertEqual(renamed.data['name'], 'Renamed')
        self.make_charter(event['id'], 'Pack of Destruction')

        self.assertEqual(self.client.delete(f'{BASE}/events/?id={event["id"]}').status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Charter.objects.exists())

    def test_game_copies_team_names_and_survives_team_and_game_changes_in_stats(self):
        event = self.make_event()
        response = self.client.post(f'{BASE}/games/', {
            'eventId': event['id'], 'startTime': '2026-04-12T10:00:00Z', 'homeTeamId': self.team1.id, 'awayTeamName': 'Wet City'},
            format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual((response.data['homeTeamName'], response.data['awayTeamName']), ('Team 1', 'Wet City'))

        self.team1.display_name = 'Renamed Team'
        self.team1.save()
        stats_game = Game.objects.create(start_date='2026-04-12T10:00:00Z', team_1=self.team1)
        self.assertEqual(self.client.get(f'{BASE}/games/?id={response.data["id"]}').data['homeTeamName'], 'Team 1')

        self.team1.delete()
        stats_game.delete()
        game = PlannedGame.objects.get(id=response.data['id'])
        self.assertIsNone(game.home_team_id)
        self.assertEqual(game.home_team_name, 'Team 1')

    def test_games_are_filtered_by_event_and_teams_must_belong_to_the_active_league(self):
        first, second = self.make_event('One'), self.make_event('Two')
        for event in (first, second):
            self.client.post(f'{BASE}/games/', {'eventId': event['id'], 'startTime': '2026-04-12T10:00:00Z'}, format='json')
        self.assertEqual(len(self.client.get(f'{BASE}/games/?eventId={first["id"]}').data), 1)

        other = self.tenant_away.owned_leagues.create(display_name='Other')
        foreign_team = other.teams.create(display_name='Foreign')
        response = self.client.post(f'{BASE}/games/', {
            'eventId': first['id'], 'startTime': '2026-04-12T10:00:00Z', 'homeTeamId': foreign_team.id}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_only_league_managers_can_use_planning(self):
        event = self.make_event()
        self.set_token_for(self.readonly_user)
        self.assertEqual(self.client.get(f'{BASE}/events/').status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.delete(f'{BASE}/events/?id={event["id"]}').status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(Event.objects.filter(id=event['id']).exists())


class CharterAndRosterTest(PlanningTestCase):
    def setUp(self):
        super().setUp()
        self.event = self.make_event()
        self.home = self.make_charter(self.event['id'], 'Pack of Destruction')
        self.away = self.make_charter(self.event['id'], 'Wet City')
        self.skaters = [self.add_skater(self.home['id'], f'Skater {n}', f'0{n}').data for n in range(1, 4)]
        self.game = self.client.post(f'{BASE}/games/', {
            'eventId': self.event['id'], 'startTime': '2026-04-12T10:00:00Z',
            'homeCharterId': self.home['id'], 'awayCharterId': self.away['id']}, format='json').data

    def test_charter_keeps_numbers_as_text_and_is_limited_to_twenty_skaters(self):
        self.assertEqual(self.skaters[0]['derbyNumber'], '01')
        for n in range(4, 21):
            self.assertEqual(self.add_skater(self.home['id'], f'Skater {n}', str(n)).status_code, status.HTTP_201_CREATED)
        response = self.add_skater(self.home['id'], 'One too many', '99')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('charterId', response.data)
        self.assertEqual(len(self.client.get(f'{BASE}/charters/?id={self.home["id"]}').data['skaters']), 20)

    def test_same_team_cannot_have_two_charters_in_one_event(self):
        response = self.client.post(f'{BASE}/charters/', {'eventId': self.event['id'], 'teamName': 'Wet City'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_charter_skater_copies_name_and_number_from_a_stats_skater(self):
        skater = Skater.objects.create(team=self.team1, derby_name='Real Name', derby_number='42')
        response = self.client.post(f'{BASE}/charter-skaters/', {'charterId': self.home['id'], 'skaterId': skater.id}, format='json')
        self.assertEqual((response.data['derbyName'], response.data['derbyNumber']), ('Real Name', '42'))

        skater.derby_name = 'Changed'
        skater.save()
        self.assertEqual(CharterSkater.objects.get(id=response.data['id']).derby_name, 'Real Name')
        skater.delete()
        self.assertEqual(CharterSkater.objects.get(id=response.data['id']).derby_number, '42')

    def test_a_skater_can_be_on_the_charter_but_rostered_for_only_one_game(self):
        second = self.client.post(f'{BASE}/games/', {
            'eventId': self.event['id'], 'startTime': '2026-04-12T12:00:00Z', 'homeCharterId': self.home['id']}, format='json').data
        ids = [s['id'] for s in self.skaters]

        first_roster = self.client.put(f'{BASE}/rosters/?gameId={self.game["id"]}', {'home': ids}, format='json')
        self.assertEqual(first_roster.status_code, status.HTTP_200_OK, first_roster.data)
        self.client.put(f'{BASE}/rosters/?gameId={second["id"]}', {'home': ids[:2]}, format='json')

        self.assertEqual(self.client.get(f'{BASE}/rosters/?gameId={self.game["id"]}').data, {'home': ids, 'away': []})
        self.assertEqual(self.client.get(f'{BASE}/rosters/?gameId={second["id"]}').data['home'], ids[:2])
        self.assertEqual(len(self.client.get(f'{BASE}/charters/?id={self.home["id"]}').data['skaters']), 3)

    def test_roster_rejects_skaters_from_another_charter_and_can_be_replaced(self):
        ids = [s['id'] for s in self.skaters]
        wrong_side = self.client.put(f'{BASE}/rosters/?gameId={self.game["id"]}', {'away': ids}, format='json')
        self.assertEqual(wrong_side.status_code, status.HTTP_400_BAD_REQUEST)

        self.client.put(f'{BASE}/rosters/?gameId={self.game["id"]}', {'home': ids}, format='json')
        replaced = self.client.put(f'{BASE}/rosters/?gameId={self.game["id"]}', {'home': ids[:1]}, format='json')
        self.assertEqual(replaced.data['home'], ids[:1])

    def test_removing_a_skater_from_the_charter_removes_them_from_rosters(self):
        ids = [s['id'] for s in self.skaters]
        self.client.put(f'{BASE}/rosters/?gameId={self.game["id"]}', {'home': ids}, format='json')
        self.client.delete(f'{BASE}/charter-skaters/?id={ids[0]}')
        self.assertEqual(self.client.get(f'{BASE}/rosters/?gameId={self.game["id"]}').data['home'], ids[1:])

    def test_charter_of_another_event_cannot_be_used_in_a_game(self):
        other_event = self.make_event('Other')
        other_charter = self.make_charter(other_event['id'], 'Elsewhere')
        response = self.client.put(f'{BASE}/games/?id={self.game["id"]}', {'homeCharterId': other_charter['id']}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_malformed_input_is_rejected_not_crashed(self):
        url = f'{BASE}/rosters/?gameId={self.game["id"]}'
        for body in ({'home': ['abc']}, {'home': [[1]]}, {'home': 5}, [1, 2]):
            self.assertEqual(self.client.put(url, body, format='json').status_code, status.HTTP_400_BAD_REQUEST, body)
        self.assertEqual(self.client.get(f'{BASE}/games/?eventId=abc').data, [])

    def test_saving_one_side_keeps_the_other_and_changing_a_charter_clears_that_roster(self):
        away_skater = self.add_skater(self.away['id'], 'Visitor', '9').data['id']
        ids = [s['id'] for s in self.skaters]
        url = f'{BASE}/rosters/?gameId={self.game["id"]}'
        self.client.put(url, {'home': ids, 'away': [away_skater]}, format='json')
        self.assertEqual(self.client.put(url, {'home': ids[:1]}, format='json').data, {'home': ids[:1], 'away': [away_skater]})

        third = self.make_charter(self.event['id'], 'Rock City')
        self.client.put(f'{BASE}/games/?id={self.game["id"]}', {'homeCharterId': third['id']}, format='json')
        self.assertEqual(self.client.get(url).data, {'home': [], 'away': [away_skater]})

    def test_a_game_needs_two_different_charters_and_parents_cannot_be_moved(self):
        same = self.client.put(f'{BASE}/games/?id={self.game["id"]}', {'awayCharterId': self.home['id']}, format='json')
        self.assertEqual(same.status_code, status.HTTP_400_BAD_REQUEST)
        other_event = self.make_event('Other')
        moved = self.client.put(f'{BASE}/games/?id={self.game["id"]}', {'eventId': other_event['id']}, format='json')
        self.assertEqual(moved.status_code, status.HTTP_400_BAD_REQUEST)
        other_charter = self.make_charter(other_event['id'], 'Elsewhere')
        for _ in range(17):
            self.add_skater(other_charter['id'], 'Filler', '1')
        skater_move = self.client.put(f'{BASE}/charter-skaters/?id={self.skaters[0]["id"]}', {'charterId': other_charter['id']}, format='json')
        self.assertEqual(skater_move.status_code, status.HTTP_400_BAD_REQUEST)

    def test_names_are_copied_from_linked_records_even_when_sent_blank(self):
        response = self.client.post(f'{BASE}/charters/', {'eventId': self.event['id'], 'teamName': '', 'teamId': self.team1.id}, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        self.assertEqual(response.data['teamName'], 'Team 1')
        self.assertEqual(self.client.get(f'{BASE}/games/?eventId=²').data, [])
