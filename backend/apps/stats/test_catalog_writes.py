"""Successful catalogue writes, delete guards, game deletes/reads, jam upsert by id, writes without a tenant."""
from django.utils import timezone
from rest_framework import status

from .models import Game, Jam, League, Skater, Team, TeamLine
from .test_utils import StatsAPITestCase


class CatalogueWriteTest(StatsAPITestCase):
    def test_league_is_renamed(self):
        response = self.client.put(
            f'/api/stats/leagues/?id={self.league.id}', {'displayName': 'Renamed'}, format='json')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['id'], self.league.id)
        self.assertEqual(response.data['displayName'], 'Renamed')
        self.league.refresh_from_db()
        self.assertEqual(self.league.display_name, 'Renamed')
        self.assertEqual(self.league.owner_id, self.tenant_home.id)

    def test_team_is_created_read_updated_and_deleted(self):
        created = self.client.post(
            '/api/stats/teams/', {'displayName': 'Fresh Team', 'leagueId': self.league.id}, format='json')

        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        team = Team.objects.get(id=created.data['id'])
        self.assertEqual((team.display_name, team.league_id), ('Fresh Team', self.league.id))
        self.assertEqual(created.data['displayName'], 'Fresh Team')
        self.assertEqual(created.data['leagueId'], self.league.id)

        read = self.client.get(f'/api/stats/teams/?id={team.id}')
        self.assertEqual(read.status_code, status.HTTP_200_OK)
        self.assertEqual((read.data['id'], read.data['displayName']), (team.id, 'Fresh Team'))

        updated = self.client.put(f'/api/stats/teams/?id={team.id}', {'displayName': 'Better Team'}, format='json')
        self.assertEqual(updated.status_code, status.HTTP_200_OK)
        self.assertEqual(updated.data['displayName'], 'Better Team')
        team.refresh_from_db()
        self.assertEqual((team.display_name, team.league_id), ('Better Team', self.league.id))

        deleted = self.client.delete(f'/api/stats/teams/?id={team.id}')
        self.assertEqual(deleted.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Team.objects.filter(id=team.id).exists())

    def test_teams_can_be_filtered_by_league(self):
        other_league = League.objects.create(display_name='Other', owner=self.tenant_home)
        other_team = Team.objects.create(league=other_league, display_name='Other Team')

        response = self.client.get(f'/api/stats/teams/?leagueId={other_league.id}')

        self.assertEqual([t['id'] for t in response.data], [other_team.id])
        everything = self.client.get('/api/stats/teams/')
        self.assertEqual({t['id'] for t in everything.data}, {self.team1.id, self.team2.id, other_team.id})

    def test_skater_is_created_read_updated_and_deleted(self):
        payload = {
            'teamId': self.team1.id, 'derbyName': 'Rolla', 'derbyNumber': '42',
            'isActive': True, 'isJammer': True, 'isCaptain': False, 'isPivot': False,
        }
        created = self.client.post('/api/stats/skaters/', payload, format='json')

        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        skater = Skater.objects.get(id=created.data['id'])
        self.assertEqual(
            (skater.team_id, skater.derby_name, skater.derby_number, skater.is_active,
             skater.is_jammer, skater.is_captain, skater.is_pivot),
            (self.team1.id, 'Rolla', '42', True, True, False, False))
        self.assertEqual((created.data['derbyName'], created.data['derbyNumber'], created.data['isJammer']),
                         ('Rolla', '42', True))

        read = self.client.get(f'/api/stats/skaters/?id={skater.id}')
        self.assertEqual(read.status_code, status.HTTP_200_OK)
        self.assertEqual((read.data['id'], read.data['derbyName']), (skater.id, 'Rolla'))

        updated = self.client.put(
            f'/api/stats/skaters/?id={skater.id}', {'isCaptain': True, 'isActive': False}, format='json')
        self.assertEqual(updated.status_code, status.HTTP_200_OK)
        self.assertEqual((updated.data['isCaptain'], updated.data['isActive']), (True, False))
        skater.refresh_from_db()
        self.assertEqual((skater.is_captain, skater.is_active, skater.derby_name, skater.is_jammer),
                         (True, False, 'Rolla', True))

        deleted = self.client.delete(f'/api/stats/skaters/?id={skater.id}')
        self.assertEqual(deleted.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Skater.objects.filter(id=skater.id).exists())
        self.assertTrue(Team.objects.filter(id=self.team1.id).exists())

    def test_skaters_can_be_filtered_by_team(self):
        s1 = Skater.objects.create(team=self.team1, derby_name='A', derby_number='1')
        Skater.objects.create(team=self.team2, derby_name='B', derby_number='2')

        response = self.client.get(f'/api/stats/skaters/?teamId={self.team1.id}')

        self.assertEqual([s['id'] for s in response.data], [s1.id])

    def test_skater_needs_all_required_fields(self):
        response = self.client.post(
            '/api/stats/skaters/', {'teamId': self.team1.id, 'derbyName': 'No Number'}, format='json')

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('derbyNumber', response.data)
        self.assertFalse(Skater.objects.exists())

    def test_team_line_is_created_read_updated_and_deleted(self):
        created = self.client.post(
            '/api/stats/team-lines/',
            {'teamId': self.team1.id, 'displayName': 'Line A', 'isActive': True}, format='json')

        self.assertEqual(created.status_code, status.HTTP_201_CREATED)
        line = TeamLine.objects.get(id=created.data['id'])
        self.assertEqual((line.team_id, line.display_name, line.is_active), (self.team1.id, 'Line A', True))
        self.assertEqual((created.data['displayName'], created.data['teamId']), ('Line A', self.team1.id))

        read = self.client.get(f'/api/stats/team-lines/?id={line.id}')
        self.assertEqual(read.status_code, status.HTTP_200_OK)
        self.assertEqual((read.data['id'], read.data['displayName']), (line.id, 'Line A'))

        updated = self.client.put(
            f'/api/stats/team-lines/?id={line.id}', {'displayName': 'Line B', 'isActive': False}, format='json')
        self.assertEqual(updated.status_code, status.HTTP_200_OK)
        line.refresh_from_db()
        self.assertEqual((line.display_name, line.is_active, line.team_id), ('Line B', False, self.team1.id))

        deleted = self.client.delete(f'/api/stats/team-lines/?id={line.id}')
        self.assertEqual(deleted.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(TeamLine.objects.filter(id=line.id).exists())

    def test_team_lines_can_be_filtered_by_team(self):
        l1 = TeamLine.objects.create(team=self.team1, display_name='L1')
        TeamLine.objects.create(team=self.team2, display_name='L2')

        response = self.client.get(f'/api/stats/team-lines/?teamId={self.team1.id}')

        self.assertEqual([row['id'] for row in response.data], [l1.id])


class DeleteGuardTest(StatsAPITestCase):
    def test_league_with_teams_cannot_be_deleted(self):
        response = self.client.delete(f'/api/stats/leagues/?id={self.league.id}')

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(League.objects.filter(id=self.league.id).exists())
        self.assertEqual(Team.objects.filter(league=self.league).count(), 2)

    def test_empty_league_is_deleted(self):
        empty = League.objects.create(display_name='Empty', owner=self.tenant_home)

        response = self.client.delete(f'/api/stats/leagues/?id={empty.id}')

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(League.objects.filter(id=empty.id).exists())
        self.assertTrue(League.objects.filter(id=self.league.id).exists())

    def test_team_with_skaters_cannot_be_deleted(self):
        Skater.objects.create(team=self.team1, derby_name='Stays', derby_number='1')

        response = self.client.delete(f'/api/stats/teams/?id={self.team1.id}')

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(Team.objects.filter(id=self.team1.id).exists())
        self.assertEqual(Skater.objects.filter(team=self.team1).count(), 1)

    def test_team_without_skaters_is_deleted(self):
        response = self.client.delete(f'/api/stats/teams/?id={self.team1.id}')

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Team.objects.filter(id=self.team1.id).exists())
        self.assertTrue(Team.objects.filter(id=self.team2.id).exists())

    def test_other_tenants_league_and_team_are_not_found_on_delete(self):
        away_league = League.objects.create(display_name='Away', owner=self.tenant_away)
        away_team = Team.objects.create(league=away_league, display_name='Away Team')

        league_response = self.client.delete(f'/api/stats/leagues/?id={away_league.id}')
        team_response = self.client.delete(f'/api/stats/teams/?id={away_team.id}')

        self.assertEqual(league_response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(team_response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(League.objects.filter(id=away_league.id).exists())
        self.assertTrue(Team.objects.filter(id=away_team.id).exists())


class GameDeleteAndReadTest(StatsAPITestCase):
    def make_game(self, team_1=None, team_2=None, tenants=None):
        game = Game.objects.create(start_date=timezone.now(), team_1=team_1, team_2=team_2)
        game.tenants.add(*(tenants or [self.tenant_home]))
        return game

    def test_deleting_a_game_removes_its_jams(self):
        game = self.make_game(self.team1, self.team2)
        other = self.make_game(self.team1, self.team2)
        Jam.objects.create(game=game, period=1, jam_number=1)
        Jam.objects.create(game=game, period=1, jam_number=2)
        kept = Jam.objects.create(game=other, period=1, jam_number=1)

        response = self.client.delete(f'/api/stats/games/?id={game.id}')

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Game.objects.filter(id=game.id).exists())
        self.assertFalse(Jam.objects.filter(game_id=game.id).exists())
        self.assertEqual(list(Jam.objects.values_list('id', flat=True)), [kept.id])
        self.assertTrue(Game.objects.filter(id=other.id).exists())

    def test_deleting_another_tenants_game_is_not_found_and_changes_nothing(self):
        game = self.make_game(tenants=[self.tenant_away])
        Jam.objects.create(game=game, period=1, jam_number=1)

        response = self.client.delete(f'/api/stats/games/?id={game.id}')

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(Game.objects.filter(id=game.id).exists())
        self.assertEqual(Jam.objects.filter(game=game).count(), 1)

    def test_skater_role_cannot_delete_a_game(self):
        game = self.make_game()
        self.set_token_for(self.readonly_user)

        response = self.client.delete(f'/api/stats/games/?id={game.id}')

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(Game.objects.filter(id=game.id).exists())

    def test_game_delete_needs_an_id(self):
        game = self.make_game()

        response = self.client.delete('/api/stats/games/')

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(Game.objects.filter(id=game.id).exists())

    def test_game_is_readable_by_id_but_not_from_another_tenant(self):
        mine = self.make_game(self.team1, self.team2)
        theirs = self.make_game(tenants=[self.tenant_away])

        ok = self.client.get(f'/api/stats/games/?id={mine.id}')
        hidden = self.client.get(f'/api/stats/games/?id={theirs.id}')

        self.assertEqual(ok.status_code, status.HTTP_200_OK)
        self.assertEqual((ok.data['id'], ok.data['teamId1'], ok.data['teamId2']),
                         (mine.id, self.team1.id, self.team2.id))
        self.assertEqual(hidden.status_code, status.HTTP_404_NOT_FOUND)

    def test_team_filter_returns_games_where_the_team_plays_on_either_side(self):
        team3 = Team.objects.create(league=self.league, display_name='Team 3')
        as_first = self.make_game(self.team1, self.team2)
        as_second = self.make_game(team3, self.team1)
        without = self.make_game(self.team2, team3)
        foreign = self.make_game(self.team1, self.team2, tenants=[self.tenant_away])

        response = self.client.get(f'/api/stats/games/?teamId={self.team1.id}')

        ids = [g['id'] for g in response.data]
        self.assertCountEqual(ids, [as_first.id, as_second.id])
        self.assertNotIn(without.id, ids)
        self.assertNotIn(foreign.id, ids)


class JamUpsertByIdTest(StatsAPITestCase):
    def setUp(self):
        super().setUp()
        self.game = Game.objects.create(start_date=timezone.now(), team_1=self.team1, team_2=self.team2)
        self.game.tenants.add(self.tenant_home)

    def test_posting_an_existing_jam_id_updates_it_and_recalculates_the_game(self):
        Jam.objects.create(game=self.game, period=1, jam_number=2, team_1_score=3, team_2_score=1)
        jam = Jam.objects.create(game=self.game, period=1, jam_number=1, team_1_score=6, team_2_score=0)
        Game.objects.filter(id=self.game.id).update(score_1=9, score_2=1)

        response = self.client.post(
            '/api/stats/jams/', {'id': jam.id, 'team1Score': 4, 'team2Score': 2}, format='json')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['id'], jam.id)
        self.assertEqual((response.data['team1Score'], response.data['team2Score']), (4, 2))
        self.assertEqual(Jam.objects.filter(game=self.game).count(), 2)
        jam.refresh_from_db()
        self.assertEqual((jam.team_1_score, jam.team_2_score), (4, 2))
        self.assertEqual((jam.period, jam.jam_number), (1, 1))
        self.game.refresh_from_db()
        # jam 1: 4 / 2, jam 2: 3 / 1
        self.assertEqual((self.game.score_1, self.game.score_2), (7, 3))

    def test_posting_another_tenants_jam_id_is_not_found_and_changes_nothing(self):
        foreign_game = Game.objects.create(start_date=timezone.now())
        foreign_game.tenants.add(self.tenant_away)
        foreign = Jam.objects.create(game=foreign_game, period=1, jam_number=1, team_1_score=5)
        Game.objects.filter(id=foreign_game.id).update(score_1=5)

        response = self.client.post('/api/stats/jams/', {'id': foreign.id, 'team1Score': 99}, format='json')

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        foreign.refresh_from_db()
        foreign_game.refresh_from_db()
        self.assertEqual(foreign.team_1_score, 5)
        self.assertEqual(foreign_game.score_1, 5)
        self.assertEqual(Jam.objects.count(), 1)


class CatalogueWritesWithoutTenantTest(StatsAPITestCase):
    """A user with no current tenant can read nothing and change nothing in the catalogue."""

    def setUp(self):
        super().setUp()
        self.skater = Skater.objects.create(team=self.team1, derby_name='Orig', derby_number='1')
        self.line = TeamLine.objects.create(team=self.team1, display_name='Orig Line')
        self.user.current_tenant = None
        self.user.save(update_fields=['current_tenant'])

    def assert_catalogue_unchanged(self):
        self.assertEqual(League.objects.count(), 1)
        self.assertEqual(League.objects.get().display_name, 'League')
        self.assertEqual(Team.objects.count(), 2)
        self.assertEqual(set(Team.objects.values_list('display_name', flat=True)), {'Team 1', 'Team 2'})
        self.assertEqual(Skater.objects.get().derby_name, 'Orig')
        self.assertEqual(TeamLine.objects.get().display_name, 'Orig Line')

    def test_creates_are_refused(self):
        responses = {
            'leagues': self.client.post('/api/stats/leagues/', {'displayName': 'New'}, format='json'),
            'teams': self.client.post(
                '/api/stats/teams/', {'displayName': 'New', 'leagueId': self.league.id}, format='json'),
            'skaters': self.client.post('/api/stats/skaters/', {
                'teamId': self.team1.id, 'derbyName': 'New', 'derbyNumber': '2',
                'isActive': True, 'isJammer': False, 'isCaptain': False, 'isPivot': False}, format='json'),
            'team-lines': self.client.post('/api/stats/team-lines/', {
                'teamId': self.team1.id, 'displayName': 'New', 'isActive': True}, format='json'),
        }

        self.assertEqual(responses['leagues'].status_code, status.HTTP_403_FORBIDDEN)
        for name in ('teams', 'skaters', 'team-lines'):
            with self.subTest(endpoint=name):
                self.assertEqual(responses[name].status_code, status.HTTP_400_BAD_REQUEST)
        self.assert_catalogue_unchanged()

    def test_updates_and_deletes_find_nothing(self):
        targets = (
            ('leagues', self.league.id, {'displayName': 'Changed'}),
            ('teams', self.team1.id, {'displayName': 'Changed'}),
            ('skaters', self.skater.id, {'derbyName': 'Changed'}),
            ('team-lines', self.line.id, {'displayName': 'Changed'}),
        )
        for name, row_id, payload in targets:
            with self.subTest(endpoint=name, method='put'):
                response = self.client.put(f'/api/stats/{name}/?id={row_id}', payload, format='json')
                self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
            with self.subTest(endpoint=name, method='delete'):
                response = self.client.delete(f'/api/stats/{name}/?id={row_id}')
                self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assert_catalogue_unchanged()
