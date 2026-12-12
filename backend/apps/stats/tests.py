"""Tests for stats module with tenant-aware games/jams."""
from datetime import datetime, timezone as dt_timezone
from urllib.parse import quote

from django.test import TestCase
from rest_framework import status
from rest_framework.test import APITestCase

from apps.users.models import Tenant, User

from .models import Game, Jam, League, Skater, Team, TeamColor, TeamLine


class LeagueModelTest(TestCase):
    def test_create_league(self):
        tenant = Tenant.objects.get(name='Home League')
        league = League.objects.create(display_name='Test League', owner=tenant)
        self.assertEqual(league.display_name, 'Test League')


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


class StatsCatalogueTenantTest(StatsAPITestCase):
    """Leagues, teams, skaters and lines are only visible inside the owning tenant."""

    def setUp(self):
        super().setUp()
        self.away_league = League.objects.create(display_name='Away Catalogue', owner=self.tenant_away)
        self.away_team = Team.objects.create(league=self.away_league, display_name='Away Team')
        self.away_skater = Skater.objects.create(team=self.away_team, derby_name='Away Skater', derby_number='1')
        self.away_line = TeamLine.objects.create(team=self.away_team, display_name='Away Line')

    def test_reads_only_show_active_tenant(self):
        self.assertEqual([l['id'] for l in self.client.get('/api/stats/leagues/').data], [self.league.id])
        self.assertEqual(
            {t['id'] for t in self.client.get('/api/stats/teams/').data}, {self.team1.id, self.team2.id})
        self.assertEqual(self.client.get('/api/stats/skaters/').data, [])
        self.assertEqual(self.client.get('/api/stats/team-lines/').data, [])
        for url in (f'/api/stats/leagues/?id={self.away_league.id}', f'/api/stats/teams/?id={self.away_team.id}',
                    f'/api/stats/skaters/?id={self.away_skater.id}', f'/api/stats/team-lines/?id={self.away_line.id}'):
            with self.subTest(url=url):
                self.assertEqual(self.client.get(url).status_code, status.HTTP_404_NOT_FOUND)

    def test_writes_cannot_touch_other_tenant(self):
        responses = [
            self.client.put(f'/api/stats/leagues/?id={self.away_league.id}', {'displayName': 'X'}, format='json'),
            self.client.delete(f'/api/stats/teams/?id={self.away_team.id}'),
            self.client.put(f'/api/stats/skaters/?id={self.away_skater.id}', {'derbyName': 'X'}, format='json'),
            self.client.delete(f'/api/stats/team-lines/?id={self.away_line.id}'),
        ]
        self.assertEqual([r.status_code for r in responses], [status.HTTP_404_NOT_FOUND] * 4)

    def test_related_ids_must_be_in_active_tenant(self):
        team = self.client.post('/api/stats/teams/', {'displayName': 'T', 'leagueId': self.away_league.id}, format='json')
        skater = self.client.post('/api/stats/skaters/', {
            'derbyName': 'S', 'derbyNumber': '2', 'teamId': self.away_team.id}, format='json')
        line = self.client.post('/api/stats/team-lines/', {'displayName': 'L', 'teamId': self.away_team.id}, format='json')
        moved = self.client.put(f'/api/stats/teams/?id={self.team1.id}', {'leagueId': self.away_league.id}, format='json')
        game = self.client.post('/api/stats/games/', {
            'startDate': '2024-01-01T10:00:00Z', 'teamId1': self.team1.id, 'teamId2': self.away_team.id}, format='json')
        self.assertEqual(
            [r.status_code for r in (team, skater, line, moved, game)], [status.HTTP_400_BAD_REQUEST] * 5)

    def test_new_league_belongs_to_active_tenant(self):
        response = self.client.post('/api/stats/leagues/', {'displayName': 'Opponents'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(League.objects.get(id=response.data['id']).owner_id, self.tenant_home.id)

    def test_home_marker_only_for_active_tenant(self):
        ok = self.client.post('/api/stats/leagues/', {'displayName': 'Us', 'tenantId': self.tenant_home.id}, format='json')
        bad = self.client.post('/api/stats/leagues/', {'displayName': 'Them', 'tenantId': self.tenant_away.id}, format='json')
        self.assertEqual(ok.status_code, status.HTTP_201_CREATED)
        self.assertEqual(bad.status_code, status.HTTP_400_BAD_REQUEST)

    def test_update_league_can_clear_home_marker(self):
        league = League.objects.create(display_name='Linked League', owner=self.tenant_home, tenant=self.tenant_home)
        response = self.client.put(f'/api/stats/leagues/?id={league.id}', {'tenantId': None}, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        league.refresh_from_db()
        self.assertIsNone(league.tenant_id)

    def test_jam_lineup_must_come_from_game_teams(self):
        game = Game.objects.create(start_date='2024-01-01T10:00:00Z', team_1=self.team1, team_2=self.team2)
        game.tenants.add(self.tenant_home)
        own = Skater.objects.create(team=self.team1, derby_name='Own', derby_number='7')
        base = {'gameId': game.id, 'jamNumber': 1, 'period': 1}
        bad = self.client.post('/api/stats/jams/', {**base, 'team1JammerId': self.away_skater.id}, format='json')
        wrong_side = self.client.post('/api/stats/jams/', {**base, 'team2JammerId': own.id}, format='json')
        ok = self.client.post('/api/stats/jams/', {**base, 'team1JammerId': own.id}, format='json')
        self.assertEqual(bad.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(wrong_side.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(ok.status_code, status.HTTP_201_CREATED)


class TeamColorAPITest(StatsAPITestCase):
    url = '/api/stats/colors/'

    def add(self, name='Teal', hex='#008080'):
        return self.client.post(self.url, {'name': name, 'hex': hex}, format='json')

    def test_list_starts_with_the_original_colors(self):
        colors = self.client.get(self.url).data
        self.assertEqual(len(colors), 10)
        self.assertEqual({k: colors[0][k] for k in ('code', 'name', 'hex')},
                         {'code': 'black', 'name': 'Black', 'hex': '#000000'})

    def test_added_color_is_listed_in_every_tenant(self):
        response = self.add()
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual((response.data['name'], response.data['hex']), ('Teal', '#008080'))

        self.user.current_tenant = self.tenant_away
        self.user.save(update_fields=['current_tenant'])
        self.assertIn(response.data, self.client.get(self.url).data)

    def set_administrator(self):
        self.user.is_administrator = True

    def test_games_keep_their_colors_when_the_list_changes(self):
        color = self.add().data
        game = {
            'startDate': '2024-01-01T10:00:00Z', 'isLive': False, 'isFinished': False,
            'teamColor1': color['code'], 'teamColorName1': 'Teal', 'teamColorHex1': '#008080',
            'teamColor2': 'black', 'teamColorName2': 'Black', 'teamColorHex2': '#000000',
        }
        created = self.client.post('/api/stats/games/', game, format='json')
        self.assertEqual(created.status_code, status.HTTP_201_CREATED)

        self.set_administrator()
        black = TeamColor.objects.get(code='black')
        deleted = self.client.delete(f"{self.url}?id={color['id']}")
        self.assertEqual(deleted.status_code, status.HTTP_204_NO_CONTENT)
        edited = self.client.put(f'{self.url}?id={black.id}', {'name': 'Onyx', 'hex': '#111111'}, format='json')
        self.assertEqual(edited.status_code, status.HTTP_200_OK)
        self.client.put(f"/api/stats/games/?id={created.data['id']}", {'location': 'Hall'}, format='json')

        saved = self.client.get(f"/api/stats/games/?id={created.data['id']}").data
        self.assertEqual({key: saved[key] for key in game if key.startswith('teamColor')},
                         {key: game[key] for key in game if key.startswith('teamColor')})

    def test_game_colors_must_be_rgb_codes(self):
        game = Game.objects.create(start_date='2024-01-01T10:00:00Z')
        game.tenants.add(self.tenant_home)
        response = self.client.put(f'/api/stats/games/?id={game.id}', {'teamColorHex1': 'red'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_administrators_can_edit_colors(self):
        color = self.add().data
        self.set_administrator()
        url = f"{self.url}?id={color['id']}"
        response = self.client.put(url, {'name': 'TEAL', 'hex': '#009090'}, format='json')
        self.assertEqual(response.data, {**color, 'name': 'TEAL', 'hex': '#009090'})
        taken = self.client.put(url, {'name': 'black'}, format='json')
        self.assertEqual(taken.status_code, status.HTTP_400_BAD_REQUEST)

    def test_administrators_can_delete_colors(self):
        color = self.add().data
        self.set_administrator()
        url = f"{self.url}?id={color['id']}"
        self.assertEqual(self.client.delete(url).status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(self.client.delete(url).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.delete(self.url).status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(self.client.delete(f'{self.url}?id=x').status_code, status.HTTP_404_NOT_FOUND)
        self.assertNotIn('Teal', [c['name'] for c in self.client.get(self.url).data])

    def test_only_administrators_can_edit_and_delete(self):
        color = self.add().data
        url = f"{self.url}?id={color['id']}"
        self.assertEqual(self.client.put(url, {'name': 'X'}, format='json').status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.delete(url).status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(TeamColor.objects.filter(id=color['id']).exists())

    def test_invalid_colors_are_refused(self):
        self.add()
        count = TeamColor.objects.count()
        for name, hex in (('teal', '#008081'), ('Teal', '#008081'), ('BLACK', '#000000'), ('', '#008080'),
                          ('x' * 51, '#008080'), ('Lime', 'lime'), ('Lime', '#0f0'), ('Lime', '#00ff0g')):
            with self.subTest(name=name, hex=hex):
                self.assertEqual(self.add(name, hex).status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(TeamColor.objects.count(), count)

    def test_only_game_editors_can_add(self):
        self.set_token_for(self.readonly_user)
        self.assertEqual(self.add().status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.get(self.url).status_code, status.HTTP_200_OK)


class NameCueAPITest(StatsAPITestCase):
    def put(self, path, obj, data):
        return self.client.put(f'/api/stats/{path}/?id={obj.id}', data, format='json')

    def create_game(self):
        game = Game.objects.create(start_date='2024-01-01T10:00:00Z')
        game.tenants.add(self.tenant_home)
        return game

    def test_teams_keep_their_name_cues(self):
        team = self.team1
        cues = [{'name': 'Toaster', 'pronunciation': 'TOH-ster'}, {'name': 'Tango', 'pronunciation': ''}]
        self.assertEqual(self.put('teams', team, {'nameCues': cues}).status_code, status.HTTP_200_OK)
        self.put('teams', team, {'displayName': 'Burnt Rolls'})
        saved = self.client.get(f'/api/stats/teams/?id={team.id}').data
        self.assertEqual((saved['displayName'], saved['nameCues']), ('Burnt Rolls', cues))

    def test_teams_without_name_cues_are_listed(self):
        team = self.team1
        self.assertEqual(self.client.get(f'/api/stats/teams/?id={team.id}').status_code, status.HTTP_200_OK)

    def test_name_cues_may_not_contain_numbers(self):
        for path, obj, data in (
            ('teams', self.team1, {'nameCues': [{'name': 'Toaster 2'}]}),
            ('games', self.create_game(), {'nameCue1': 'Toaster 2'}),
        ):
            self.assertEqual(self.put(path, obj, data).status_code, status.HTTP_400_BAD_REQUEST)

    def test_games_have_a_name_cue_per_team(self):
        game = self.create_game()
        response = self.put('games', game, {'nameCue1': 'Toaster', 'nameCue2': 'Cats'})
        self.assertEqual((response.data['nameCue1'], response.data['nameCue2']), ('Toaster', 'Cats'))
        response = self.put('games', game, {'nameCue1': '', 'nameCue2': ''})
        self.assertEqual((response.data['nameCue1'], response.data['nameCue2']), ('', ''))

    def test_teams_in_a_game_may_not_have_the_same_name_cue(self):
        game = self.create_game()
        self.put('games', game, {'nameCue1': 'Toaster'})
        self.assertEqual(self.put('games', game, {'nameCue2': 'toaster'}).status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(self.put('games', game, {'nameCue2': 'Cats'}).status_code, status.HTTP_200_OK)


class GameTenantAPITest(StatsAPITestCase):
    def setUp(self):
        super().setUp()
        self.game_home = Game.objects.create(
            start_date='2024-01-01T10:00:00Z',
            team_1=self.team1,
            team_2=self.team2,
            is_live=True,
        )
        self.game_home.tenants.add(self.tenant_home)

        self.game_away = Game.objects.create(
            start_date='2024-01-02T10:00:00Z',
            team_1=self.team1,
            team_2=self.team2,
            is_live=True,
        )
        self.game_away.tenants.add(self.tenant_away)

    def test_games_filtered_by_current_tenant(self):
        response = self.client.get('/api/stats/games/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]['id'], self.game_home.id)

    def test_create_game_defaults_to_current_tenant(self):
        payload = {
            'startDate': '2024-06-15T14:00:00Z',
            'location': 'Test Arena',
            'teamId1': self.team1.id,
            'teamColor1': 'Red',
            'teamId2': self.team2.id,
            'teamColor2': 'Blue',
            'isLive': False,
            'isFinished': False,
        }
        response = self.client.post('/api/stats/games/', payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        created = Game.objects.get(id=response.data['id'])
        self.assertEqual(set(created.tenants.values_list('id', flat=True)), {self.tenant_home.id})

    def test_live_game_filtered_by_tenant(self):
        response = self.client.get('/api/stats/games/live/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['id'], self.game_home.id)

    def test_write_denied_without_current_tenant(self):
        self.user.current_tenant = None
        self.user.save(update_fields=['current_tenant'])

        payload = {
            'startDate': '2024-06-15T14:00:00Z',
            'location': 'No Tenant',
            'teamId1': self.team1.id,
            'teamId2': self.team2.id,
            'isLive': False,
            'isFinished': False,
        }
        response = self.client.post('/api/stats/games/', payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_score_fields_are_ignored_on_game_update(self):
        response = self.client.put(
            f'/api/stats/games/?id={self.game_home.id}',
            {'score1': 999, 'score2': 888},
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.game_home.refresh_from_db()
        self.assertEqual(self.game_home.score_1, 0)
        self.assertEqual(self.game_home.score_2, 0)


class JamTenantAPITest(StatsAPITestCase):
    def setUp(self):
        super().setUp()
        self.game_home = Game.objects.create(start_date='2024-01-01T10:00:00Z', team_1=self.team1, team_2=self.team2)
        self.game_home.tenants.add(self.tenant_home)
        self.game_away = Game.objects.create(start_date='2024-01-02T10:00:00Z', team_1=self.team1, team_2=self.team2)
        self.game_away.tenants.add(self.tenant_away)

    def test_jams_follow_game_tenant(self):
        Jam.objects.create(game=self.game_home, jam_number=1, period=1)
        Jam.objects.create(game=self.game_away, jam_number=1, period=1)

        response = self.client.get('/api/stats/jams/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]['gameId'], self.game_home.id)

    def test_delete_jam_by_legacy_composite_key(self):
        Jam.objects.create(game=self.game_home, jam_number=3, period=1)

        response = self.client.delete(
            f'/api/stats/jams/?gameId={self.game_home.id}&period=1&jamNumber=3'
        )

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(
            Jam.objects.filter(game=self.game_home, jam_number=3, period=1).exists()
        )

    def test_get_jam_by_legacy_composite_key(self):
        jam = Jam.objects.create(game=self.game_home, jam_number=3, period=1, team_2_score=4)

        response = self.client.get(
            f'/api/stats/jams/?gameId={self.game_home.id}&period=1&jamNumber=3'
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['id'], jam.id)
        self.assertEqual(response.data['team2Score'], 4)

    def test_post_updates_existing_jam_by_legacy_composite_key(self):
        jam = Jam.objects.create(game=self.game_home, jam_number=3, period=1, team_2_score=1)

        response = self.client.post(
            '/api/stats/jams/',
            {'gameId': self.game_home.id, 'period': 1, 'jamNumber': 3, 'team2Score': 4},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        jam.refresh_from_db()
        self.assertEqual(jam.team_2_score, 4)
        self.assertEqual(Jam.objects.filter(game=self.game_home, jam_number=3, period=1).count(), 1)
        self.game_home.refresh_from_db()
        self.assertEqual(self.game_home.score_1, 0)
        self.assertEqual(self.game_home.score_2, 4)

    def test_post_creates_new_jam_and_recalculates_total_game_scores(self):
        Jam.objects.create(game=self.game_home, jam_number=1, period=1, team_1_score=6, team_2_score=2)

        response = self.client.post(
            '/api/stats/jams/',
            {'gameId': self.game_home.id, 'period': 1, 'jamNumber': 2, 'team1Score': 4, 'team2Score': 1},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.game_home.refresh_from_db()
        self.assertEqual(self.game_home.score_1, 10)
        self.assertEqual(self.game_home.score_2, 3)

    def test_put_updates_existing_jam_by_legacy_composite_key(self):
        jam = Jam.objects.create(game=self.game_home, jam_number=3, period=1, team_2_score=1)

        response = self.client.put(
            f'/api/stats/jams/?gameId={self.game_home.id}&period=1&jamNumber=3',
            {'team2Score': 5},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        jam.refresh_from_db()
        self.assertEqual(jam.team_2_score, 5)
        self.game_home.refresh_from_db()
        self.assertEqual(self.game_home.score_1, 0)
        self.assertEqual(self.game_home.score_2, 5)

    def test_put_updates_existing_jam_by_id(self):
        jam = Jam.objects.create(game=self.game_home, jam_number=3, period=1, team_2_score=1)

        response = self.client.put(
            f'/api/stats/jams/?id={jam.id}',
            {'team2Score': 6},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        jam.refresh_from_db()
        self.assertEqual(jam.team_2_score, 6)
        self.game_home.refresh_from_db()
        self.assertEqual(self.game_home.score_1, 0)
        self.assertEqual(self.game_home.score_2, 6)

    def test_delete_jam_recalculates_game_scores(self):
        Jam.objects.create(game=self.game_home, jam_number=1, period=1, team_1_score=12, team_2_score=8)
        Jam.objects.create(game=self.game_home, jam_number=2, period=1, team_1_score=5, team_2_score=3)

        response = self.client.delete(
            f'/api/stats/jams/?gameId={self.game_home.id}&period=1&jamNumber=1'
        )

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.game_home.refresh_from_db()
        self.assertEqual(self.game_home.score_1, 5)
        self.assertEqual(self.game_home.score_2, 3)

    def test_get_jams_filtered_by_game_id(self):
        Jam.objects.create(game=self.game_home, jam_number=1, period=1)
        Jam.objects.create(game=self.game_home, jam_number=2, period=1)
        Jam.objects.create(game=self.game_away, jam_number=1, period=1)

        response = self.client.get(f'/api/stats/jams/?gameId={self.game_home.id}')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 2)
        self.assertTrue(all(jam['gameId'] == self.game_home.id for jam in response.data))

    def test_jam_actions_accept_legacy_composite_key(self):
        Jam.objects.create(game=self.game_home, jam_number=3, period=1)

        response = self.client.get(
            f'/api/stats/jams/actions/?gameId={self.game_home.id}&period=1&jamNumber=3'
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn('edit', response.data)
        self.assertIn('delete', response.data)


class JamDeltaAPITest(StatsAPITestCase):
    """Incremental (?updatedAfter) jam fetching used by the live/data-entry polls."""

    def setUp(self):
        super().setUp()
        self.game_home = Game.objects.create(start_date='2024-01-01T10:00:00Z', team_1=self.team1, team_2=self.team2)
        self.game_home.tenants.add(self.tenant_home)
        self.game_away = Game.objects.create(start_date='2024-01-02T10:00:00Z', team_1=self.team1, team_2=self.team2)
        self.game_away.tenants.add(self.tenant_away)

        # Deterministic timestamps: jam1/jam2 are "old", jam3 is "new".
        # updated_on is auto_now, so we override it via .update() (which does not
        # re-trigger auto_now) to avoid relying on wall-clock timing.
        self.old_time = datetime(2024, 1, 1, 10, 0, 0, tzinfo=dt_timezone.utc)
        self.cutoff = datetime(2024, 1, 1, 11, 0, 0, tzinfo=dt_timezone.utc)
        self.new_time = datetime(2024, 1, 1, 12, 0, 0, tzinfo=dt_timezone.utc)

        self.jam1 = Jam.objects.create(game=self.game_home, jam_number=1, period=1)
        self.jam2 = Jam.objects.create(game=self.game_home, jam_number=2, period=1)
        self.jam3 = Jam.objects.create(game=self.game_home, jam_number=3, period=1)
        Jam.objects.filter(id__in=[self.jam1.id, self.jam2.id]).update(updated_on=self.old_time)
        Jam.objects.filter(id=self.jam3.id).update(updated_on=self.new_time)

    def test_delta_returns_only_changed_jams(self):
        response = self.client.get(
            f'/api/stats/jams/?gameId={self.game_home.id}&updatedAfter={quote(self.cutoff.isoformat())}'
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        changed_ids = [jam['id'] for jam in response.data['jams']]
        self.assertEqual(changed_ids, [self.jam3.id])

    def test_delta_all_ids_lists_every_current_jam(self):
        response = self.client.get(
            f'/api/stats/jams/?gameId={self.game_home.id}&updatedAfter={quote(self.cutoff.isoformat())}'
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertCountEqual(
            response.data['allIds'], [self.jam1.id, self.jam2.id, self.jam3.id]
        )

    def test_delta_all_ids_reflects_deletions_for_client_prune(self):
        self.jam2.delete()

        response = self.client.get(
            f'/api/stats/jams/?gameId={self.game_home.id}&updatedAfter={quote(self.cutoff.isoformat())}'
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertNotIn(self.jam2.id, response.data['allIds'])
        self.assertCountEqual(response.data['allIds'], [self.jam1.id, self.jam3.id])

    def test_no_updated_after_keeps_bare_array_contract(self):
        response = self.client.get(f'/api/stats/jams/?gameId={self.game_home.id}')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIsInstance(response.data, list)
        self.assertEqual(len(response.data), 3)

    def test_invalid_updated_after_returns_400(self):
        response = self.client.get(
            f'/api/stats/jams/?gameId={self.game_home.id}&updatedAfter=not-a-timestamp'
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_delta_respects_tenant_scoping(self):
        # jam belonging to a game in a different tenant must never leak.
        Jam.objects.create(game=self.game_away, jam_number=1, period=1)

        response = self.client.get(
            f'/api/stats/jams/?gameId={self.game_away.id}&updatedAfter={quote(self.old_time.isoformat())}'
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['jams'], [])
        self.assertEqual(response.data['allIds'], [])


class StatsCompressionTest(StatsAPITestCase):
    """GZipMiddleware compresses API responses when the client accepts gzip."""

    def test_jams_response_is_gzipped_when_accepted(self):
        game = Game.objects.create(start_date='2024-01-01T10:00:00Z', team_1=self.team1, team_2=self.team2)
        game.tenants.add(self.tenant_home)
        # Enough rows to clear GZipMiddleware's ~200 byte minimum.
        for i in range(1, 6):
            Jam.objects.create(game=game, jam_number=i, period=1)

        response = self.client.get(
            f'/api/stats/jams/?gameId={game.id}',
            HTTP_ACCEPT_ENCODING='gzip',
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.headers.get('Content-Encoding'), 'gzip')
