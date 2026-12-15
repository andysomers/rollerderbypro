"""Tests for stats games, jams, live updates and compression, with tenant-aware access."""
from datetime import datetime, timezone as dt_timezone
from urllib.parse import quote

from rest_framework import status
from rest_framework.test import APIClient

from apps.users.models import Tenant, User

from .models import Game, Jam
from .test_utils import StatsAPITestCase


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
        self.assertEqual(response.data['id'], created.id)
        self.assertEqual(response.data['location'], 'Test Arena')
        self.assertEqual(response.data['teamId1'], self.team1.id)
        self.assertEqual(response.data['teamColor1'], 'Red')
        self.assertEqual(response.data['teamId2'], self.team2.id)
        self.assertEqual(response.data['teamColor2'], 'Blue')
        self.assertIs(response.data['isLive'], False)
        self.assertIs(response.data['isFinished'], False)
        self.assertEqual(response.data['score1'], 0)
        self.assertEqual(response.data['score2'], 0)
        self.assertEqual(response.data['tenantIds'], [self.tenant_home.id])

    def test_live_game_filtered_by_tenant(self):
        response = self.client.get('/api/stats/games/live/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['id'], self.game_home.id)
        self.assertEqual(response.data['tenantIds'], [self.tenant_home.id])

    def test_live_game_is_404_when_tenant_has_no_live_game(self):
        # The other tenant's game stays live, so this also proves it is not leaked.
        Game.objects.filter(id=self.game_home.id).update(is_live=False)

        response = self.client.get('/api/stats/games/live/')

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(Game.objects.get(id=self.game_away.id).is_live)

    def test_live_game_is_403_for_user_without_roles(self):
        nobody = User.objects.create_user(username='nobody', password='testpass123', display_name='Nobody')
        nobody.tenants.add(self.tenant_home)
        nobody.current_tenant = self.tenant_home
        nobody.save(update_fields=['current_tenant'])
        self.set_token_for(nobody)

        response = self.client.get('/api/stats/games/live/')

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_get_game_of_other_tenant_by_id_is_404(self):
        response = self.client.get(f'/api/stats/games/?id={self.game_away.id}')

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_get_game_of_current_tenant_by_id_returns_it(self):
        response = self.client.get(f'/api/stats/games/?id={self.game_home.id}')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['id'], self.game_home.id)

    def test_put_game_of_other_tenant_is_404_and_unchanged(self):
        response = self.client.put(
            f'/api/stats/games/?id={self.game_away.id}',
            {'location': 'Hijacked'},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.game_away.refresh_from_db()
        self.assertNotEqual(self.game_away.location, 'Hijacked')

    def test_delete_game_of_other_tenant_is_404_and_kept(self):
        response = self.client.delete(f'/api/stats/games/?id={self.game_away.id}')

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(Game.objects.filter(id=self.game_away.id).exists())

    def test_post_game_with_tenant_ids_user_is_not_member_of_is_400(self):
        outsider_tenant = Tenant.objects.create(name='Outsider League')
        games_before = Game.objects.count()
        payload = {
            'startDate': '2024-06-15T14:00:00Z',
            'location': 'Foreign Tenant',
            'teamId1': self.team1.id,
            'teamId2': self.team2.id,
            'isLive': False,
            'isFinished': False,
            'tenantIds': [outsider_tenant.id],
        }

        response = self.client.post('/api/stats/games/', payload, format='json')

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('tenantIds', response.data)
        self.assertEqual(Game.objects.count(), games_before)
        self.assertFalse(Game.objects.filter(location='Foreign Tenant').exists())

    def test_put_game_with_tenant_ids_user_is_not_member_of_is_400_and_unchanged(self):
        outsider_tenant = Tenant.objects.create(name='Outsider League')

        response = self.client.put(
            f'/api/stats/games/?id={self.game_home.id}',
            {'location': 'Moved', 'tenantIds': [outsider_tenant.id]},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('tenantIds', response.data)
        self.game_home.refresh_from_db()
        self.assertNotEqual(self.game_home.location, 'Moved')
        self.assertEqual(set(self.game_home.tenants.values_list('id', flat=True)), {self.tenant_home.id})

    def test_skater_cannot_create_update_or_delete_game(self):
        self.set_token_for(self.readonly_user)
        games_before = Game.objects.count()
        payload = {
            'startDate': '2024-06-15T14:00:00Z',
            'location': 'Skater Game',
            'teamId1': self.team1.id,
            'teamId2': self.team2.id,
            'isLive': False,
            'isFinished': False,
        }

        post = self.client.post('/api/stats/games/', payload, format='json')
        put = self.client.put(f'/api/stats/games/?id={self.game_home.id}', {'location': 'Skater Edit'}, format='json')
        delete = self.client.delete(f'/api/stats/games/?id={self.game_home.id}')

        self.assertEqual(post.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(put.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(delete.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(Game.objects.count(), games_before)
        self.game_home.refresh_from_db()
        self.assertNotEqual(self.game_home.location, 'Skater Edit')

    def test_unauthenticated_game_requests_are_rejected(self):
        anonymous = APIClient()
        games_before = Game.objects.count()

        get = anonymous.get('/api/stats/games/')
        post = anonymous.post('/api/stats/games/', {'location': 'Anon'}, format='json')

        self.assertEqual(get.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(post.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(Game.objects.count(), games_before)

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
        games_before = Game.objects.count()
        response = self.client.post('/api/stats/games/', payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(Game.objects.count(), games_before)
        self.assertFalse(Game.objects.filter(location='No Tenant').exists())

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
        created = Jam.objects.get(game=self.game_home, period=1, jam_number=2)
        self.assertEqual(response.data['id'], created.id)
        self.assertEqual(response.data['gameId'], self.game_home.id)
        self.assertEqual(response.data['period'], 1)
        self.assertEqual(response.data['jamNumber'], 2)
        self.assertEqual(response.data['team1Score'], 4)
        self.assertEqual(response.data['team2Score'], 1)
        # Totals: team 1 = 6 + 4 = 10, team 2 = 2 + 1 = 3.
        self.game_home.refresh_from_db()
        self.assertEqual(self.game_home.score_1, 10)
        self.assertEqual(self.game_home.score_2, 3)

    def _second_home_game(self):
        game = Game.objects.create(start_date='2024-01-03T10:00:00Z', team_1=self.team1, team_2=self.team2)
        game.tenants.add(self.tenant_home)
        return game

    def test_put_moving_jam_to_another_game_recalculates_both_games(self):
        other_game = self._second_home_game()
        jam = Jam.objects.create(game=self.game_home, jam_number=1, period=1, team_1_score=6, team_2_score=2)
        Jam.objects.create(game=self.game_home, jam_number=2, period=1, team_1_score=1, team_2_score=1)
        Game.objects.filter(id=self.game_home.id).update(score_1=7, score_2=3)

        response = self.client.put(
            f'/api/stats/jams/?id={jam.id}', {'gameId': other_game.id}, format='json'
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.game_home.refresh_from_db()
        other_game.refresh_from_db()
        self.assertEqual((self.game_home.score_1, self.game_home.score_2), (1, 1))
        self.assertEqual((other_game.score_1, other_game.score_2), (6, 2))

    def test_post_moving_jam_by_id_to_another_game_recalculates_both_games(self):
        other_game = self._second_home_game()
        jam = Jam.objects.create(game=self.game_home, jam_number=1, period=1, team_1_score=6, team_2_score=2)
        Game.objects.filter(id=self.game_home.id).update(score_1=6, score_2=2)

        response = self.client.post(
            '/api/stats/jams/', {'id': jam.id, 'gameId': other_game.id}, format='json'
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.game_home.refresh_from_db()
        other_game.refresh_from_db()
        self.assertEqual((self.game_home.score_1, self.game_home.score_2), (0, 0))
        self.assertEqual((other_game.score_1, other_game.score_2), (6, 2))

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

    # --- Game score recalculation boundaries -------------------------------

    def test_delete_last_jam_resets_game_score_to_zero(self):
        Jam.objects.create(game=self.game_home, jam_number=1, period=1, team_1_score=7, team_2_score=3)
        Game.objects.filter(id=self.game_home.id).update(score_1=7, score_2=3)

        response = self.client.delete(f'/api/stats/jams/?gameId={self.game_home.id}&period=1&jamNumber=1')

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.game_home.refresh_from_db()
        self.assertEqual(self.game_home.score_1, 0)
        self.assertEqual(self.game_home.score_2, 0)

    def test_update_one_of_several_jams_keeps_the_others_in_the_sum(self):
        Jam.objects.create(game=self.game_home, jam_number=1, period=1, team_1_score=6, team_2_score=2)
        Jam.objects.create(game=self.game_home, jam_number=2, period=1, team_1_score=4, team_2_score=5)
        target = Jam.objects.create(game=self.game_home, jam_number=3, period=1, team_1_score=1, team_2_score=1)

        response = self.client.put(f'/api/stats/jams/?id={target.id}', {'team1Score': 9}, format='json')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        # Team 1 = 6 + 4 + 9 = 19; team 2 = 2 + 5 + 1 = 8 (unchanged jam values still counted).
        self.game_home.refresh_from_db()
        self.assertEqual(self.game_home.score_1, 19)
        self.assertEqual(self.game_home.score_2, 8)

    def test_changing_team_1_score_recalculates_both_totals(self):
        Jam.objects.create(game=self.game_home, jam_number=1, period=1, team_1_score=3, team_2_score=2)
        jam = Jam.objects.create(game=self.game_home, jam_number=2, period=1, team_1_score=2, team_2_score=4)

        response = self.client.put(f'/api/stats/jams/?id={jam.id}', {'team1Score': 10}, format='json')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        # Team 1 = 3 + 10 = 13; team 2 = 2 + 4 = 6.
        self.game_home.refresh_from_db()
        self.assertEqual(self.game_home.score_1, 13)
        self.assertEqual(self.game_home.score_2, 6)

    def test_score_deltas_add_to_the_stored_score_so_two_editors_do_not_overwrite_each_other(self):
        jam = Jam.objects.create(game=self.game_home, jam_number=1, period=1, team_1_score=5, team_2_score=1)
        body = {'gameId': self.game_home.id, 'period': 1, 'jamNumber': 1}

        # Two devices both saw 5 and each add one point.
        first = self.client.post('/api/stats/jams/', {**body, 'team1ScoreDelta': 1}, format='json')
        second = self.client.post('/api/stats/jams/', {**body, 'team1ScoreDelta': 1, 'team2ScoreDelta': -4}, format='json')

        self.assertEqual(first.data['team1Score'], 6)
        self.assertEqual(second.data['team1Score'], 7)
        self.assertEqual(second.data['team2Score'], 0)  # never below zero
        jam.refresh_from_db()
        self.game_home.refresh_from_db()
        self.assertEqual((jam.team_1_score, jam.team_2_score), (7, 0))
        self.assertEqual((self.game_home.score_1, self.game_home.score_2), (7, 0))

    def test_invalid_score_delta_is_400(self):
        Jam.objects.create(game=self.game_home, jam_number=1, period=1, team_1_score=5)
        response = self.client.post(
            '/api/stats/jams/', {'gameId': self.game_home.id, 'period': 1, 'jamNumber': 1, 'team1ScoreDelta': 'x'}, format='json'
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('team1ScoreDelta', response.data)
        huge = self.client.post(
            '/api/stats/jams/', {'gameId': self.game_home.id, 'period': 1, 'jamNumber': 1, 'team1ScoreDelta': 10**10}, format='json'
        )
        self.assertEqual(huge.status_code, status.HTTP_400_BAD_REQUEST)

    def test_extra_data_merge_keeps_the_other_skaters_penalties_and_laps(self):
        import json
        Jam.objects.create(
            game=self.game_home, jam_number=1, period=1,
            extra_data=json.dumps({
                'penalties': [{'skaterId': 1, 'code': '?'}, {'skaterId': 2, 'code': '?'}],
                'laps': [{'skaterId': 2, 'segment': 3, 'lane': 1}],
            }),
        )
        # A stale editor of skater 1 only knew about skater 1: it adds a second penalty and a lap.
        sent = {'penalties': [{'skaterId': 1, 'code': '?'}, {'skaterId': 1, 'code': '?'}], 'laps': [{'skaterId': 1, 'segment': 2, 'lane': 0}]}
        response = self.client.post(
            '/api/stats/jams/',
            {'gameId': self.game_home.id, 'period': 1, 'jamNumber': 1, 'extraData': json.dumps(sent), 'extraDataSkaterIds': [1]},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        stored = json.loads(Jam.objects.get(game=self.game_home, jam_number=1).extra_data)
        self.assertEqual(sorted(p['skaterId'] for p in stored['penalties']), [1, 1, 2])
        self.assertEqual(sorted(lap['skaterId'] for lap in stored['laps']), [1, 2])

    def test_zero_scoring_jam_resets_stale_game_score_to_zero(self):
        Game.objects.filter(id=self.game_home.id).update(score_1=5, score_2=5)
        response = self.client.post(
            '/api/stats/jams/',
            {'gameId': self.game_home.id, 'period': 1, 'jamNumber': 1, 'team1Score': 0, 'team2Score': 0},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.game_home.refresh_from_db()
        self.assertEqual(self.game_home.score_1, 0)
        self.assertEqual(self.game_home.score_2, 0)

    def test_jam_write_does_not_touch_another_games_score(self):
        other_game = Game.objects.create(start_date='2024-01-03T10:00:00Z', team_1=self.team1, team_2=self.team2)
        other_game.tenants.add(self.tenant_home)
        Jam.objects.create(game=other_game, jam_number=1, period=1, team_1_score=1, team_2_score=1)
        # Stored score deliberately differs from its jam sum (1/1): any recalculation would change it.
        Game.objects.filter(id=other_game.id).update(score_1=20, score_2=15)

        post = self.client.post(
            '/api/stats/jams/',
            {'gameId': self.game_home.id, 'period': 1, 'jamNumber': 1, 'team1Score': 4, 'team2Score': 2},
            format='json',
        )
        delete = self.client.delete(f'/api/stats/jams/?gameId={self.game_home.id}&period=1&jamNumber=1')

        self.assertEqual(post.status_code, status.HTTP_201_CREATED)
        self.assertEqual(delete.status_code, status.HTTP_204_NO_CONTENT)
        other_game.refresh_from_db()
        self.assertEqual(other_game.score_1, 20)
        self.assertEqual(other_game.score_2, 15)

    # --- Tenant isolation of jam reads and writes --------------------------

    def test_post_jam_for_other_tenants_game_is_404_and_changes_nothing(self):
        Game.objects.filter(id=self.game_away.id).update(score_1=5, score_2=6)
        jams_before = Jam.objects.count()

        response = self.client.post(
            '/api/stats/jams/',
            {'gameId': self.game_away.id, 'period': 1, 'jamNumber': 1, 'team1Score': 9, 'team2Score': 9},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(Jam.objects.count(), jams_before)
        self.game_away.refresh_from_db()
        self.assertEqual(self.game_away.score_1, 5)
        self.assertEqual(self.game_away.score_2, 6)

    def test_get_jam_of_other_tenant_by_id_is_404(self):
        away_jam = Jam.objects.create(game=self.game_away, jam_number=1, period=1)

        response = self.client.get(f'/api/stats/jams/?id={away_jam.id}')

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_get_jam_of_other_tenant_by_composite_key_is_404(self):
        Jam.objects.create(game=self.game_away, jam_number=1, period=1)

        response = self.client.get(f'/api/stats/jams/?gameId={self.game_away.id}&period=1&jamNumber=1')

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_put_jam_of_other_tenant_by_id_is_404_and_unchanged(self):
        away_jam = Jam.objects.create(game=self.game_away, jam_number=1, period=1, team_1_score=2)

        response = self.client.put(f'/api/stats/jams/?id={away_jam.id}', {'team1Score': 50}, format='json')

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        away_jam.refresh_from_db()
        self.assertEqual(away_jam.team_1_score, 2)

    def test_put_jam_of_other_tenant_by_composite_key_is_404_and_unchanged(self):
        away_jam = Jam.objects.create(game=self.game_away, jam_number=1, period=1, team_1_score=2)

        response = self.client.put(
            f'/api/stats/jams/?gameId={self.game_away.id}&period=1&jamNumber=1',
            {'team1Score': 50},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        away_jam.refresh_from_db()
        self.assertEqual(away_jam.team_1_score, 2)

    def test_delete_jam_of_other_tenant_by_id_is_404_and_kept(self):
        away_jam = Jam.objects.create(game=self.game_away, jam_number=1, period=1, team_1_score=2)
        Game.objects.filter(id=self.game_away.id).update(score_1=2)

        response = self.client.delete(f'/api/stats/jams/?id={away_jam.id}')

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(Jam.objects.filter(id=away_jam.id).exists())
        self.game_away.refresh_from_db()
        self.assertEqual(self.game_away.score_1, 2)

    def test_delete_jam_of_other_tenant_by_composite_key_is_404_and_kept(self):
        away_jam = Jam.objects.create(game=self.game_away, jam_number=1, period=1)

        response = self.client.delete(
            f'/api/stats/jams/?gameId={self.game_away.id}&period=1&jamNumber=1'
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(Jam.objects.filter(id=away_jam.id).exists())

    def test_put_own_jam_with_other_tenants_game_id_is_404_and_unchanged(self):
        jam = Jam.objects.create(game=self.game_home, jam_number=1, period=1, team_1_score=2)

        response = self.client.put(
            f'/api/stats/jams/?id={jam.id}',
            {'gameId': self.game_away.id, 'team1Score': 30},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        jam.refresh_from_db()
        self.assertEqual(jam.game_id, self.game_home.id)
        self.assertEqual(jam.team_1_score, 2)

    def test_jam_write_without_current_tenant_is_403(self):
        jam = Jam.objects.create(game=self.game_home, jam_number=1, period=1, team_1_score=2)
        self.user.current_tenant = None
        self.user.save(update_fields=['current_tenant'])

        post = self.client.post(
            '/api/stats/jams/',
            {'gameId': self.game_home.id, 'period': 1, 'jamNumber': 2},
            format='json',
        )
        put = self.client.put(f'/api/stats/jams/?id={jam.id}', {'team1Score': 9}, format='json')
        delete = self.client.delete(f'/api/stats/jams/?id={jam.id}')

        self.assertEqual(post.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(put.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(delete.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(Jam.objects.filter(game=self.game_home).count(), 1)
        jam.refresh_from_db()
        self.assertEqual(jam.team_1_score, 2)

    # --- Roles -------------------------------------------------------------

    def test_skater_cannot_write_jams(self):
        jam = Jam.objects.create(game=self.game_home, jam_number=1, period=1, team_1_score=2)
        Game.objects.filter(id=self.game_home.id).update(score_1=2)
        self.set_token_for(self.readonly_user)

        post = self.client.post(
            '/api/stats/jams/',
            {'gameId': self.game_home.id, 'period': 1, 'jamNumber': 2, 'team1Score': 5},
            format='json',
        )
        put = self.client.put(f'/api/stats/jams/?id={jam.id}', {'team1Score': 9}, format='json')
        delete = self.client.delete(f'/api/stats/jams/?id={jam.id}')

        self.assertEqual(post.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(put.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(delete.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(Jam.objects.filter(game=self.game_home).count(), 1)
        jam.refresh_from_db()
        self.assertEqual(jam.team_1_score, 2)
        self.game_home.refresh_from_db()
        self.assertEqual(self.game_home.score_1, 2)

    def test_skater_can_read_jams(self):
        Jam.objects.create(game=self.game_home, jam_number=1, period=1)
        self.set_token_for(self.readonly_user)

        response = self.client.get(f'/api/stats/jams/?gameId={self.game_home.id}')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)

    def test_bench_user_can_write_jams(self):
        bench = User.objects.create_user(username='bench', password='testpass123', display_name='Bench', is_bench=True)
        bench.tenants.add(self.tenant_home)
        bench.current_tenant = self.tenant_home
        bench.save(update_fields=['current_tenant'])
        self.set_token_for(bench)

        response = self.client.post(
            '/api/stats/jams/',
            {'gameId': self.game_home.id, 'period': 1, 'jamNumber': 1, 'team1Score': 3, 'team2Score': 1},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(Jam.objects.filter(game=self.game_home).count(), 1)
        self.game_home.refresh_from_db()
        self.assertEqual(self.game_home.score_1, 3)
        self.assertEqual(self.game_home.score_2, 1)

    def test_unauthenticated_jam_requests_are_rejected(self):
        jam = Jam.objects.create(game=self.game_home, jam_number=1, period=1, team_1_score=2)
        anonymous = APIClient()

        get = anonymous.get('/api/stats/jams/')
        post = anonymous.post(
            '/api/stats/jams/',
            {'gameId': self.game_home.id, 'period': 1, 'jamNumber': 2},
            format='json',
        )
        delete = anonymous.delete(f'/api/stats/jams/?id={jam.id}')

        for response in (get, post, delete):
            self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(Jam.objects.filter(game=self.game_home).count(), 1)

    # --- Jam key errors ----------------------------------------------------

    def test_put_and_delete_without_any_key_are_400_and_change_nothing(self):
        jam = Jam.objects.create(game=self.game_home, jam_number=1, period=1, team_1_score=2)

        put = self.client.put('/api/stats/jams/', {'team1Score': 9}, format='json')
        delete = self.client.delete('/api/stats/jams/')

        self.assertEqual(put.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(delete.status_code, status.HTTP_400_BAD_REQUEST)
        jam.refresh_from_db()
        self.assertEqual(jam.team_1_score, 2)

    def test_put_and_delete_with_partial_composite_key_are_400_and_change_nothing(self):
        jam = Jam.objects.create(game=self.game_home, jam_number=1, period=1, team_1_score=2)
        partial = f'gameId={self.game_home.id}&period=1'

        put = self.client.put(f'/api/stats/jams/?{partial}', {'team1Score': 9}, format='json')
        delete = self.client.delete(f'/api/stats/jams/?{partial}')

        self.assertEqual(put.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(delete.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('error', put.data)
        jam.refresh_from_db()
        self.assertEqual(jam.team_1_score, 2)

    def test_put_unknown_jam_id_is_404(self):
        response = self.client.put('/api/stats/jams/?id=999999', {'team1Score': 9}, format='json')

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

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

