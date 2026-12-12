"""Tests for stats games, jams, live updates and compression, with tenant-aware access."""
from datetime import datetime, timezone as dt_timezone
from urllib.parse import quote

from rest_framework import status

from apps.users.models import Tenant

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

