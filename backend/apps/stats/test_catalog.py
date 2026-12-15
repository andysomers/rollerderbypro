"""Tests for the stats catalogue: leagues, teams, skaters, lines, colors, and the permitted actions."""
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APIClient

from apps.users.models import Tenant
from apps.users.testing import ActionsAPITestCase, make_user

from .models import Game, Jam, League, Skater, Team, TeamColor, TeamLine
from .test_utils import StatsAPITestCase


class LeagueModelTest(TestCase):
    def test_create_league(self):
        tenant = Tenant.objects.get(name='Home League')
        league = League.objects.create(display_name='Test League', owner=tenant)
        self.assertEqual(league.display_name, 'Test League')


class StatsCatalogueTenantTest(StatsAPITestCase):
    """Leagues, teams, skaters and lines are only visible and writable inside the owning tenant."""

    def setUp(self):
        super().setUp()
        self.away_league = League.objects.create(display_name='Away Catalogue', owner=self.tenant_away)
        self.away_team = Team.objects.create(league=self.away_league, display_name='Away Team')
        self.away_skater = Skater.objects.create(team=self.away_team, derby_name='Away Skater', derby_number='1')
        self.away_line = TeamLine.objects.create(team=self.away_team, display_name='Away Line')
        self.home_skater = Skater.objects.create(team=self.team1, derby_name='Home Skater', derby_number='9')
        self.home_line = TeamLine.objects.create(team=self.team1, display_name='Home Line')

    def test_lists_show_only_the_active_tenant(self):
        self.assertEqual([row['id'] for row in self.client.get('/api/stats/leagues/').data], [self.league.id])
        self.assertEqual(
            {t['id'] for t in self.client.get('/api/stats/teams/').data}, {self.team1.id, self.team2.id})
        self.assertEqual([s['id'] for s in self.client.get('/api/stats/skaters/').data], [self.home_skater.id])
        self.assertEqual([row['id'] for row in self.client.get('/api/stats/team-lines/').data], [self.home_line.id])

    def test_own_rows_are_readable_by_id(self):
        for url, row, field, name in (
                ('leagues', self.league, 'displayName', 'League'),
                ('teams', self.team1, 'displayName', 'Team 1'),
                ('skaters', self.home_skater, 'derbyName', 'Home Skater'),
                ('team-lines', self.home_line, 'displayName', 'Home Line')):
            with self.subTest(url=url):
                response = self.client.get(f'/api/stats/{url}/?id={row.id}')
                self.assertEqual(response.status_code, status.HTTP_200_OK)
                self.assertEqual((response.data['id'], response.data[field]), (row.id, name))

    def test_other_tenants_rows_are_not_readable_by_id(self):
        for url, row in (('leagues', self.away_league), ('teams', self.away_team),
                         ('skaters', self.away_skater), ('team-lines', self.away_line)):
            with self.subTest(url=url):
                self.assertEqual(self.client.get(f'/api/stats/{url}/?id={row.id}').status_code,
                                 status.HTTP_404_NOT_FOUND)

    def test_writes_cannot_touch_other_tenants_rows(self):
        attempts = (
            ('put', 'leagues', self.away_league, {'displayName': 'X'}),
            ('delete', 'leagues', self.away_league, None),
            ('put', 'teams', self.away_team, {'displayName': 'X'}),
            ('delete', 'teams', self.away_team, None),
            ('put', 'skaters', self.away_skater, {'derbyName': 'X'}),
            ('delete', 'skaters', self.away_skater, None),
            ('put', 'team-lines', self.away_line, {'displayName': 'X'}),
            ('delete', 'team-lines', self.away_line, None),
        )
        for verb, url, row, payload in attempts:
            with self.subTest(verb=verb, url=url):
                call = getattr(self.client, verb)
                target = f'/api/stats/{url}/?id={row.id}'
                response = call(target, payload, format='json') if payload else call(target)
                self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
                self.assertEqual(
                    [League.objects.get(id=self.away_league.id).display_name,
                     Team.objects.get(id=self.away_team.id).display_name,
                     Skater.objects.get(id=self.away_skater.id).derby_name,
                     TeamLine.objects.get(id=self.away_line.id).display_name],
                    ['Away Catalogue', 'Away Team', 'Away Skater', 'Away Line'])

    def test_team_cannot_be_created_in_another_tenants_league(self):
        response = self.client.post(
            '/api/stats/teams/', {'displayName': 'T', 'leagueId': self.away_league.id}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('leagueId', response.data)
        self.assertFalse(Team.objects.filter(display_name='T').exists())

    def test_team_cannot_be_moved_to_another_tenants_league(self):
        response = self.client.put(
            f'/api/stats/teams/?id={self.team1.id}', {'leagueId': self.away_league.id}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('leagueId', response.data)
        self.team1.refresh_from_db()
        self.assertEqual(self.team1.league_id, self.league.id)

    def test_skater_cannot_be_created_or_moved_into_another_tenants_team(self):
        created = self.client.post('/api/stats/skaters/', {
            'derbyName': 'S', 'derbyNumber': '2', 'teamId': self.away_team.id,
            'isActive': True, 'isJammer': False, 'isCaptain': False, 'isPivot': False}, format='json')
        moved = self.client.put(
            f'/api/stats/skaters/?id={self.home_skater.id}', {'teamId': self.away_team.id}, format='json')
        for response in (created, moved):
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertIn('teamId', response.data)
        self.assertFalse(Skater.objects.filter(derby_name='S').exists())
        self.home_skater.refresh_from_db()
        self.assertEqual(self.home_skater.team_id, self.team1.id)

    def test_line_cannot_be_created_or_moved_into_another_tenants_team(self):
        created = self.client.post(
            '/api/stats/team-lines/',
            {'displayName': 'L', 'teamId': self.away_team.id, 'isActive': True}, format='json')
        moved = self.client.put(
            f'/api/stats/team-lines/?id={self.home_line.id}', {'teamId': self.away_team.id}, format='json')
        for response in (created, moved):
            self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
            self.assertIn('teamId', response.data)
        self.assertFalse(TeamLine.objects.filter(display_name='L').exists())
        self.home_line.refresh_from_db()
        self.assertEqual(self.home_line.team_id, self.team1.id)

    def test_game_cannot_use_another_tenants_team(self):
        response = self.client.post('/api/stats/games/', {
            'startDate': '2024-01-01T10:00:00Z', 'isLive': False, 'isFinished': False,
            'teamId1': self.team1.id, 'teamId2': self.away_team.id}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('teamId2', response.data)
        self.assertEqual(Game.objects.count(), 0)

    def test_new_league_belongs_to_active_tenant(self):
        response = self.client.post('/api/stats/leagues/', {'displayName': 'Opponents'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(League.objects.get(id=response.data['id']).owner_id, self.tenant_home.id)

    def test_writes_without_active_tenant_are_refused(self):
        self.user.current_tenant = None
        self.user.save(update_fields=['current_tenant'])
        response = self.client.post('/api/stats/leagues/', {'displayName': 'Nowhere'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(League.objects.filter(display_name='Nowhere').exists())
        self.assertEqual(self.client.get('/api/stats/leagues/').data, [])

    def test_home_marker_can_point_at_active_tenant(self):
        response = self.client.post(
            '/api/stats/leagues/', {'displayName': 'Us', 'tenantId': self.tenant_home.id}, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(League.objects.get(id=response.data['id']).tenant_id, self.tenant_home.id)

    def test_home_marker_cannot_point_at_other_tenant_on_create(self):
        response = self.client.post(
            '/api/stats/leagues/', {'displayName': 'Them', 'tenantId': self.tenant_away.id}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('tenantId', response.data)
        self.assertFalse(League.objects.filter(display_name='Them').exists())

    def test_home_marker_cannot_be_moved_to_other_tenant(self):
        league = League.objects.create(display_name='Linked League', owner=self.tenant_home, tenant=self.tenant_home)
        response = self.client.put(
            f'/api/stats/leagues/?id={league.id}', {'tenantId': self.tenant_away.id}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('tenantId', response.data)
        league.refresh_from_db()
        self.assertEqual(league.tenant_id, self.tenant_home.id)

    def test_update_league_can_clear_home_marker(self):
        league = League.objects.create(display_name='Linked League', owner=self.tenant_home, tenant=self.tenant_home)
        response = self.client.put(f'/api/stats/leagues/?id={league.id}', {'tenantId': None}, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        league.refresh_from_db()
        self.assertIsNone(league.tenant_id)


class StatsCatalogueRolesTest(StatsAPITestCase):
    """Who may read and write the catalogue (bench and skaters read only)."""

    def setUp(self):
        super().setUp()
        self.bench = make_user('bench', self.tenant_home, is_bench=True)
        self.no_role = make_user('no_role', self.tenant_home)
        self.home_skater = Skater.objects.create(team=self.team1, derby_name='Home Skater', derby_number='9')
        self.writes = (
            ('leagues', {'displayName': 'New League'}),
            ('teams', {'displayName': 'New Team', 'leagueId': self.league.id}),
            ('skaters', {'derbyName': 'New Skater', 'derbyNumber': '5', 'teamId': self.team1.id,
                         'isActive': True, 'isJammer': False, 'isCaptain': False, 'isPivot': False}),
            ('team-lines', {'displayName': 'New Line', 'teamId': self.team1.id, 'isActive': True}),
        )

    def counts(self):
        return (League.objects.count(), Team.objects.count(), Skater.objects.count(), TeamLine.objects.count())

    def test_trainer_payloads_are_valid(self):
        """Guards the role tests below: these exact payloads are accepted for a trainer."""
        for url, payload in self.writes:
            with self.subTest(url=url):
                self.assertEqual(self.client.post(f'/api/stats/{url}/', payload, format='json').status_code,
                                 status.HTTP_201_CREATED)

    def test_skater_and_bench_cannot_write(self):
        before = self.counts()
        for user in (self.readonly_user, self.bench):
            self.set_token_for(user)
            for url, payload in self.writes:
                with self.subTest(user=user.username, url=url):
                    response = self.client.post(f'/api/stats/{url}/', payload, format='json')
                    self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.counts(), before)

    def test_skater_and_bench_cannot_change_or_delete_rows(self):
        for user in (self.readonly_user, self.bench):
            self.set_token_for(user)
            with self.subTest(user=user.username):
                put = self.client.put(f'/api/stats/skaters/?id={self.home_skater.id}', {'derbyName': 'X'}, format='json')
                delete = self.client.delete(f'/api/stats/skaters/?id={self.home_skater.id}')
                self.assertEqual((put.status_code, delete.status_code),
                                 (status.HTTP_403_FORBIDDEN, status.HTTP_403_FORBIDDEN))
                self.assertEqual(Skater.objects.get(id=self.home_skater.id).derby_name, 'Home Skater')

    def test_skater_and_bench_can_read(self):
        for user in (self.readonly_user, self.bench):
            self.set_token_for(user)
            for url in ('leagues', 'teams', 'skaters', 'team-lines'):
                with self.subTest(user=user.username, url=url):
                    self.assertEqual(self.client.get(f'/api/stats/{url}/').status_code, status.HTTP_200_OK)

    def test_member_without_role_cannot_read(self):
        self.set_token_for(self.no_role)
        for url in ('leagues', 'teams', 'skaters', 'team-lines'):
            with self.subTest(url=url):
                self.assertEqual(self.client.get(f'/api/stats/{url}/').status_code, status.HTTP_403_FORBIDDEN)

    def test_anonymous_is_refused(self):
        anonymous = APIClient()
        before = self.counts()
        for url, payload in self.writes:
            with self.subTest(url=url):
                self.assertEqual(anonymous.get(f'/api/stats/{url}/').status_code, status.HTTP_401_UNAUTHORIZED)
                self.assertEqual(anonymous.post(f'/api/stats/{url}/', payload, format='json').status_code,
                                 status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(self.counts(), before)


class JamLineupTest(StatsAPITestCase):
    """A jam's line-up may only use skaters and lines of the game's own teams."""

    def setUp(self):
        super().setUp()
        self.away_league = League.objects.create(display_name='Away Catalogue', owner=self.tenant_away)
        self.away_team = Team.objects.create(league=self.away_league, display_name='Away Team')
        self.away_skater = Skater.objects.create(team=self.away_team, derby_name='Away Skater', derby_number='1')
        self.game = Game.objects.create(start_date='2024-01-01T10:00:00Z', team_1=self.team1, team_2=self.team2)
        self.game.tenants.add(self.tenant_home)
        self.own = Skater.objects.create(team=self.team1, derby_name='Own', derby_number='7')
        self.other_side_line = TeamLine.objects.create(team=self.team2, display_name='Team 2 Line')
        self.base = {'gameId': self.game.id, 'jamNumber': 1, 'period': 1}

    def post(self, **lineup):
        return self.client.post('/api/stats/jams/', {**self.base, **lineup}, format='json')

    def test_skater_of_another_tenants_team_is_refused(self):
        response = self.post(team1JammerId=self.away_skater.id)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('team1JammerId', response.data)
        self.assertEqual(Jam.objects.count(), 0)

    def test_skater_on_the_wrong_side_is_refused(self):
        response = self.post(team2JammerId=self.own.id)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('team2JammerId', response.data)
        self.assertEqual(Jam.objects.count(), 0)

    def test_line_of_the_other_team_is_refused(self):
        response = self.post(team1LineId=self.other_side_line.id)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('team1LineId', response.data)
        self.assertEqual(Jam.objects.count(), 0)

    def test_valid_lineup_is_stored(self):
        own_line = TeamLine.objects.create(team=self.team1, display_name='Own Line')
        response = self.post(team1JammerId=self.own.id, team1LineId=own_line.id)
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        jam = Jam.objects.get(game=self.game, jam_number=1, period=1)
        self.assertEqual((jam.team_1_jammer_id, jam.team_1_line_id), (self.own.id, own_line.id))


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
        self.user.save(update_fields=['is_administrator'])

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
        self.assertIn('teamColorHex1', response.data)
        game.refresh_from_db()
        self.assertEqual(game.team_color_hex_1, '')

    def test_color_update_needs_an_id(self):
        self.set_administrator()
        response = self.client.put(self.url, {'name': 'X'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_color_update_with_bad_hex_changes_nothing(self):
        color = self.add().data
        self.set_administrator()
        response = self.client.put(f"{self.url}?id={color['id']}", {'hex': 'teal'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('hex', response.data)
        self.assertEqual(TeamColor.objects.get(id=color['id']).hex, '#008080')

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
