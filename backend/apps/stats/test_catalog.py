"""Tests for the stats catalogue: leagues, teams, skaters, lines, colors, and the permitted actions."""
from django.test import TestCase
from rest_framework import status

from apps.users.models import Tenant
from apps.users.testing import ActionsAPITestCase

from .models import Game, Jam, League, Skater, Team, TeamColor, TeamLine
from .test_utils import StatsAPITestCase


class LeagueModelTest(TestCase):
    def test_create_league(self):
        tenant = Tenant.objects.get(name='Home League')
        league = League.objects.create(display_name='Test League', owner=tenant)
        self.assertEqual(league.display_name, 'Test League')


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



# =============================================================================
# Permitted actions (which edit/delete buttons the frontend shows)
# =============================================================================

class StatsActionsTest(ActionsAPITestCase):
    def setUp(self):
        super().setUp()
        self.league = League.objects.create(display_name='League', owner=self.home)
        self.empty_league = League.objects.create(display_name='Empty League', owner=self.home)
        self.team = Team.objects.create(league=self.league, display_name='Team')
        self.empty_team = Team.objects.create(league=self.league, display_name='Empty Team')
        self.skater_record = Skater.objects.create(team=self.team, derby_name='Skater', derby_number='1')
        self.line = TeamLine.objects.create(team=self.team, display_name='Line')
        self.game = Game.objects.create(start_date='2024-01-01T10:00:00Z', team_1=self.team, team_2=self.empty_team)
        self.game.tenants.add(self.home)
        self.jam = Jam.objects.create(game=self.game, jam_number=1, period=1)

    def test_league_actions(self):
        url = '/api/stats/leagues/actions/'
        self.assertActions(url, {
            self.admin: ['edit'], self.trainer: ['edit'], self.outsider: ['edit'],
            self.bench: [], self.skater: [],
            self.no_role: status.HTTP_403_FORBIDDEN, None: status.HTTP_401_UNAUTHORIZED,
        })
        # Delete only for an empty league in the active tenant.
        self.assertActions(f'{url}?id={self.empty_league.id}', {
            self.admin: ['edit', 'delete'], self.trainer: ['edit', 'delete'], self.outsider: ['edit'],
            self.bench: [], self.skater: [],
            self.no_role: status.HTTP_403_FORBIDDEN, None: status.HTTP_401_UNAUTHORIZED,
        })
        self.assertActions(f'{url}?id={self.league.id}', {self.admin: ['edit'], self.trainer: ['edit']})
        self.assertActions(f'{url}?id=999999', {self.trainer: ['edit']})

    def test_team_actions(self):
        url = '/api/stats/teams/actions/'
        self.assertActions(url, {
            self.admin: ['edit'], self.trainer: ['edit'], self.outsider: ['edit'],
            self.bench: [], self.skater: [],
            self.no_role: status.HTTP_403_FORBIDDEN, None: status.HTTP_401_UNAUTHORIZED,
        })
        # Delete only for a team without skaters in the active tenant.
        self.assertActions(f'{url}?id={self.empty_team.id}', {
            self.admin: ['edit', 'delete'], self.trainer: ['edit', 'delete'], self.outsider: ['edit'],
            self.bench: [], self.skater: [],
            self.no_role: status.HTTP_403_FORBIDDEN, None: status.HTTP_401_UNAUTHORIZED,
        })
        self.assertActions(f'{url}?id={self.team.id}', {self.admin: ['edit'], self.trainer: ['edit']})
        self.assertActions(f'{url}?id=999999', {self.trainer: ['edit']})

    def test_skater_actions(self):
        url = '/api/stats/skaters/actions/'
        self.assertActions(url, {
            self.admin: ['edit'], self.trainer: ['edit'], self.outsider: ['edit'],
            self.bench: [], self.skater: [],
            self.no_role: status.HTTP_403_FORBIDDEN, None: status.HTTP_401_UNAUTHORIZED,
        })
        self.assertActions(f'{url}?id={self.skater_record.id}', {
            self.admin: ['edit', 'delete'], self.trainer: ['edit', 'delete'],
            self.bench: [], self.skater: [],
            self.no_role: status.HTTP_403_FORBIDDEN, None: status.HTTP_401_UNAUTHORIZED,
        })

    def test_skater_actions_hide_delete_from_other_league(self):
        # DELETE answers 404 outside the active tenant, so no delete button there.
        self.assertActions(f'/api/stats/skaters/actions/?id={self.skater_record.id}', {self.outsider: ['edit']})
        self.assertActions('/api/stats/skaters/actions/?id=999999', {self.trainer: ['edit']})

    def test_game_actions(self):
        url = '/api/stats/games/actions/'
        self.assertActions(url, {
            self.admin: ['edit'], self.trainer: ['edit'], self.bench: ['edit'], self.outsider: ['edit'],
            self.skater: [],
            self.no_role: status.HTTP_403_FORBIDDEN, None: status.HTTP_401_UNAUTHORIZED,
        })
        self.assertActions(f'{url}?id={self.game.id}', {
            self.admin: ['edit', 'delete'], self.trainer: ['edit', 'delete'], self.bench: ['edit', 'delete'],
            self.outsider: ['edit'], self.skater: [],
            self.no_role: status.HTTP_403_FORBIDDEN, None: status.HTTP_401_UNAUTHORIZED,
        })
        self.assertActions(f'{url}?id=999999', {self.trainer: ['edit']})

    def test_game_shared_with_other_league_can_be_deleted_there(self):
        self.game.tenants.add(self.away)
        self.assertActions(f'/api/stats/games/actions/?id={self.game.id}', {self.outsider: ['edit', 'delete']})

    def test_team_line_actions(self):
        url = '/api/stats/team-lines/actions/'
        self.assertActions(url, {
            self.admin: ['edit'], self.trainer: ['edit'], self.outsider: ['edit'],
            self.bench: [], self.skater: [],
            self.no_role: status.HTTP_403_FORBIDDEN, None: status.HTTP_401_UNAUTHORIZED,
        })
        self.assertActions(f'{url}?id={self.line.id}', {
            self.admin: ['edit', 'delete'], self.trainer: ['edit', 'delete'],
            self.bench: [], self.skater: [],
            self.no_role: status.HTTP_403_FORBIDDEN, None: status.HTTP_401_UNAUTHORIZED,
        })

    def test_team_line_actions_hide_delete_from_other_league(self):
        # DELETE answers 404 outside the active tenant, so no delete button there.
        self.assertActions(f'/api/stats/team-lines/actions/?id={self.line.id}', {self.outsider: ['edit']})
        self.assertActions('/api/stats/team-lines/actions/?id=999999', {self.trainer: ['edit']})

    def test_jam_actions(self):
        url = '/api/stats/jams/actions/'
        self.assertActions(url, {
            self.admin: ['edit'], self.trainer: ['edit'], self.bench: ['edit'], self.outsider: ['edit'],
            self.skater: [],
            self.no_role: status.HTTP_403_FORBIDDEN, None: status.HTTP_401_UNAUTHORIZED,
        })
        self.assertActions(f'{url}?id={self.jam.id}', {
            self.admin: ['edit', 'delete'], self.trainer: ['edit', 'delete'], self.bench: ['edit', 'delete'],
            self.outsider: ['edit'], self.skater: [],
            self.no_role: status.HTTP_403_FORBIDDEN, None: status.HTTP_401_UNAUTHORIZED,
        })
        self.assertActions(f'{url}?id=999999', {self.bench: ['edit']})
        # An incomplete composite key names no jam.
        self.assertActions(f'{url}?gameId={self.game.id}&period=1', {self.bench: ['edit']})
