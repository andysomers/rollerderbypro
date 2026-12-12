"""Tests for StatsBook uploads, with small made-up StatsBooks."""
from datetime import datetime
from io import BytesIO
from unittest.mock import patch

from django.core.files.uploadedfile import SimpleUploadedFile
from django.test import SimpleTestCase
from openpyxl import Workbook
from rest_framework import status

from .models import Game, Jam, League, Skater, StatsBook, StatsBookSkater, Team
from .statsbook_parser import AWAY, HOME, StatsBookError, parse_statsbook
from .tests import StatsAPITestCase


def make_statsbook(changes=None, without=()):
    """A StatsBook file of two jams in period 1 (with a star pass) and one in period 2.

    changes: {sheet: {cell: value}} on top of it; without: sheets to leave out.
    """
    cells = {
        'IGRF': {
            'A10': 'LEAGUE', 'B7': datetime(2024, 1, 1),
            'B10': 'Antwerp Roller Derby', 'B11': 'One Love', 'I10': 'Nantes Roller Derby', 'I11': 'Duchesses',
            'B14': '1', 'C14': 'Home Jammer', 'B15': '02', 'C15': 'Home Pivot', 'B16': 3.0, 'C16': 'Home Blocker',
            'B17': '99*', 'C17': 'Home Reserve',
            'I14': '1', 'J14': 'Away Jammer', 'I15': '5', 'J15': 'Away Pivot',
            'C36': 7, 'J36': 4, 'C37': 0, 'J37': 3, 'F36': 1, 'L36': 0, 'F37': 1, 'L37': 1,
        },
        'Score': {
            'A3': 'JAM', 'T3': 'JAM', 'A45': 'JAM', 'T45': 'JAM',
            # Period 1 jam 1: both jammers score
            'A4': 1.0, 'B4': '1', 'D4': 'X', 'E4': 'X', 'H4': 4.0, 'I4': 3.0,
            'T4': 1.0, 'U4': '1', 'AA4': 4.0,
            # Period 1 jam 2: star pass by the home team, away is lead but loses it
            'A5': 2.0, 'B5': '1', 'G5': 'X', 'A6': 'SP', 'B6': '02', 'H6': 0.0,
            'T5': 2.0, 'U5': '1', 'V5': 'X', 'W5': 'X', 'AA5': 0.0, 'T6': 'SP*',
            # Period 2 jam 1: injury
            'A46': 1.0, 'B46': '1', 'F46': 'X', 'T46': 1.0, 'U46': '5', 'AA46': 3.0,
        },
        'Lineups': {
            'A3': 'Jam', 'AA3': 'Jam', 'A45': 'Jam', 'AA45': 'Jam',
            'A4': 1, 'C4': '1', 'G4': '02', 'K4': 3, 'L4': '+', 'M4': '-', 'O4': '?',
            'AA4': 1, 'AC4': '1', 'AG4': '5',
            'A5': 2, 'C5': '1', 'G5': '02', 'K5': '3', 'L5': 'S',
            'A6': 'SP', 'B6': 'X', 'C6': '02', 'G6': '1', 'K6': '3', 'L6': '$',
            'AA5': 2, 'AC5': '1', 'AA6': 'SP*',
            'A46': 1, 'B46': 'X', 'C46': '1', 'G46': '3', 'AA46': 1, 'AC46': '5',
        },
        'Penalties': {
            'A3': '#', 'P3': '#', 'AC3': '#', 'AR3': '#',
            'A4': '3', 'B4': 'b', 'B5': 1.0,
            'AC4': '3', 'AD4': 'X', 'AD5': 1.0, 'AR4': '1', 'AS4': 'C', 'AS5': 1.0,
        },
    }
    workbook = Workbook()
    workbook.remove(workbook.active)
    for sheet, values in cells.items():
        if sheet in without:
            continue
        worksheet = workbook.create_sheet(sheet)
        for cell, value in {**values, **(changes or {}).get(sheet, {})}.items():
            worksheet[cell] = value
    file = BytesIO()
    workbook.save(file)
    file.seek(0)
    return file


class StatsBookParserTest(SimpleTestCase):

    def test_rosters(self):
        book = parse_statsbook(make_statsbook())
        home = book.teams[HOME]
        self.assertEqual(str(home), 'Antwerp Roller Derby / One Love')
        self.assertEqual(
            [(s.number, s.name, s.is_skating) for s in home.skaters.values()],
            [('1', 'Home Jammer', True), ('02', 'Home Pivot', True), ('3', 'Home Blocker', True),
             ('99', 'Home Reserve', False)])
        self.assertEqual(book.jams, {(1, 1), (1, 2), (2, 1)})
        self.assertEqual(book.warnings, [])

    def test_scores(self):
        book = parse_statsbook(make_statsbook())
        jam_1, jam_2, star_pass, period_2 = book.teams[HOME].scores
        self.assertEqual((jam_1.number, jam_1.trips, jam_1.is_lead, jam_1.is_called), ('1', [4, 3], True, True))
        self.assertEqual((jam_2.jam_number, jam_2.is_no_initial, jam_2.is_star_pass), (2, True, False))
        self.assertEqual((star_pass.jam_number, star_pass.number, star_pass.is_star_pass), (2, '02', True))
        self.assertEqual((period_2.period, period_2.jam_number, period_2.is_injury), (2, 1, True))
        # The other team's star pass (SP*) is not a score
        self.assertEqual([(s.period, s.jam_number, sum(s.trips)) for s in book.teams[AWAY].scores],
                         [(1, 1, 4), (1, 2, 0), (2, 1, 3)])
        self.assertTrue(book.teams[AWAY].scores[1].is_lost)

    def test_lineups(self):
        lineups = parse_statsbook(make_statsbook()).teams[HOME].lineups
        self.assertEqual(
            {number: (line.position, line.box) for (period, jam, number), line in lineups.items()
             if (period, jam) == (1, 1)},
            {'1': ('jammer', ''), '02': ('pivot', ''), '3': ('blocker', '+ -')})
        # A star pass doesn't add skaters or change positions
        self.assertEqual(
            {number: (line.position, line.box, line.box_after_star_pass)
             for (period, jam, number), line in lineups.items() if (period, jam) == (1, 2)},
            {'1': ('jammer', '', ''), '02': ('pivot', '', ''), '3': ('blocker', 'S', '$')})
        # "noPivot": the skater in the pivot column is a fourth blocker
        self.assertEqual(lineups[(2, 1, '3')].position, 'blocker')

    def test_penalties(self):
        book = parse_statsbook(make_statsbook())
        self.assertEqual([(p.number, p.period, p.jam_number, p.code) for p in book.teams[HOME].penalties],
                         [('3', 1, 1, 'B'), ('3', 2, 1, 'X')])
        self.assertEqual([(p.number, p.period) for p in book.teams[AWAY].penalties], [('1', 2)])

    def test_warnings(self):
        cases = [
            ({'IGRF': {'C36': 9}}, 'the StatsBook reports 9 points in period 1, but lists 7'),
            ({'IGRF': {'L37': 2}}, 'the StatsBook reports 2 penalties in period 2, but lists 1'),
            ({'IGRF': {'B18': '1'}}, 'skater 1 is on the roster twice'),
            ({'Score': {'B5': '77'}}, 'skater 77 (jammer, period 1 jam 2) is not on the roster'),
            ({'Score': {'B4': None}}, '7 points without a jammer number in period 1 jam 1'),
            ({'Score': {'H4': 'x'}}, 'unreadable points "x" in period 1 jam 1'),
            ({'Lineups': {'S4': '1'}}, 'skater 1 is in the line-up twice in period 1 jam 1'),
            ({'Lineups': {'AA7': 3, 'AC7': '1'}}, 'line-up for period 1 jam 3, which has no score'),
            ({'Penalties': {'B5': 8}}, 'skater 3 has a penalty in period 1 with an unknown jam number "8"'),
        ]
        for changes, expected in cases:
            with self.subTest(expected=expected):
                warnings = parse_statsbook(make_statsbook(changes)).warnings
                self.assertTrue(any(expected in warning for warning in warnings), warnings)

    def test_unusable_files(self):
        blank = {'Score': {f'{column}{row}': None for column in 'AT' for row in (4, 5, 6, 46)}}
        cases = [
            (BytesIO(b'not a zip file'), 'could not be read'),
            (make_statsbook(without=['Score', 'IGRF']), 'no IGRF, Score sheet'),
            (make_statsbook({'Lineups': {'AA45': 'Period'}}), 'unknown layout (Lineups sheet)'),
            (make_statsbook(blank), 'No jams found'),
        ]
        for file, expected in cases:
            with self.subTest(expected=expected):
                with self.assertRaises(StatsBookError) as raised:
                    parse_statsbook(file)
                self.assertIn(expected, str(raised.exception))

    def test_zip_bombs_are_refused(self):
        with patch('apps.stats.statsbook_parser.MAX_UNZIPPED_SIZE', 100):
            with self.assertRaisesMessage(StatsBookError, 'too large'):
                parse_statsbook(make_statsbook())


class StatsBookAPITest(StatsAPITestCase):

    def setUp(self):
        super().setUp()
        self.nantes = Team.objects.create(
            league=League.objects.create(display_name='Nantes RD', owner=self.tenant_home),
            display_name='Les Duchesses')
        self.antwerp = Team.objects.create(
            league=League.objects.create(display_name='Antwerp Roller Derby', owner=self.tenant_home),
            display_name='One Love')
        # The StatsBook's home team is team 2 of the game
        self.game = self.create_game(self.nantes, self.antwerp)
        self.url = f'/api/stats/statsbooks/?gameId={self.game.id}'
        self.jams_url = f'/api/stats/statsbooks/jams/?gameId={self.game.id}'

    def create_game(self, team_1, team_2, tenant=None, is_finished=True):
        game = Game.objects.create(
            start_date='2024-01-01T10:00:00Z', team_1=team_1, team_2=team_2, is_finished=is_finished)
        game.tenants.add(tenant or self.tenant_home)
        return game

    def upload(self, changes=None, url=None, **data):
        file = SimpleUploadedFile('statsbook.xlsx', make_statsbook(changes).read())
        return self.client.post(url or self.url, {'file': file, **data}, format='multipart')

    def test_upload_stores_the_statsbook_by_game_team(self):
        ours = Skater.objects.create(team=self.antwerp, derby_name='Local Name', derby_number='3')
        Skater.objects.create(team=self.antwerp, derby_name='Twin 1', derby_number='1')
        Skater.objects.create(team=self.antwerp, derby_name='Twin 2', derby_number='1')

        response = self.upload()

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(
            {key: response.data[key] for key in (
                'gameId', 'fileName', 'jamCount', 'score1', 'score2', 'penalties1', 'penalties2', 'warnings')},
            {'gameId': self.game.id, 'fileName': 'statsbook.xlsx', 'jamCount': 3,
             'score1': 7, 'score2': 7, 'penalties1': 1, 'penalties2': 2, 'warnings': []})

        statsbook = StatsBook.objects.get(game=self.game)
        blocker = statsbook.skaters.get(team=2, derby_number='3')
        self.assertEqual((blocker.derby_name, blocker.skater), ('Home Blocker', ours))
        self.assertEqual([(line.jam.jam_number, line.position) for line in blocker.lineups.all()],
                         [(1, 'blocker'), (2, 'blocker'), (1, 'blocker')])
        self.assertEqual([(p.period, p.jam.jam_number, p.code) for p in blocker.penalties.all()],
                         [(1, 1, 'B'), (2, 1, 'X')])
        # Two of our skaters have this number, so it isn't clear which one it is
        jammer = statsbook.skaters.get(team=2, derby_number='1')
        self.assertIsNone(jammer.skater)
        self.assertEqual([(s.points, s.trips) for s in jammer.scores.all()], [(7, [4, 3]), (0, []), (0, [])])
        self.assertEqual(self.client.get(self.url).data, response.data)

    def test_upload_leaves_recorded_jams_and_score_alone(self):
        jam = Jam.objects.create(game=self.game, period=1, jam_number=1, team_1_score=2)
        self.upload()
        jam.refresh_from_db()
        self.game.refresh_from_db()
        self.assertEqual((jam.team_1_score, jam.team_2_score), (2, 0))
        self.assertEqual((self.game.score_1, self.game.jams.count()), (0, 1))

    def test_upload_replaces_an_earlier_one(self):
        self.upload()
        response = self.upload({'Score': {'H4': 1.0}})
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(StatsBook.objects.count(), 1)
        self.assertEqual(response.data['score2'], 4)

    def test_failed_upload_keeps_an_earlier_one(self):
        before = self.upload().data
        with patch('apps.stats.statsbook_import.StatsBookPenalty.objects.bulk_create', side_effect=RuntimeError):
            with self.assertRaises(RuntimeError):
                self.upload()
        self.assertEqual(self.client.get(self.url).data, before)

    def test_unclear_teams_are_asked_for(self):
        url = f'/api/stats/statsbooks/?gameId={self.create_game(self.team1, self.team2).id}'
        response = self.upload(url=url)
        self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(response.data['homeTeam'], 'Antwerp Roller Derby / One Love')
        self.assertFalse(StatsBook.objects.exists())

        response = self.upload(url=url, homeTeam='2')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(StatsBookSkater.objects.get(derby_name='Home Jammer').team, 2)

    def test_signs_of_another_game_are_warned_about(self):
        response = self.upload({'IGRF': {'I10': 'Brisbane', 'I11': 'Punk', 'B7': datetime(2024, 2, 2)}})
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['warnings'], [
            'The StatsBook has "Brisbane / Punk" where this game has "Nantes RD / Les Duchesses"',
            'The StatsBook is from 2024-02-02, but this game is on 2024-01-01',
        ])

    def test_refused_uploads(self):
        unfinished = self.create_game(self.nantes, self.antwerp, is_finished=False)
        teamless = self.create_game(None, self.antwerp)
        junk = SimpleUploadedFile('junk.xlsx', b'junk')
        responses = [
            self.upload(url=f'/api/stats/statsbooks/?gameId={unfinished.id}'),
            self.upload(url=f'/api/stats/statsbooks/?gameId={teamless.id}'),
            self.upload(url='/api/stats/statsbooks/'),
            self.upload(homeTeam='3'),
            self.client.post(self.url, {}, format='multipart'),
            self.client.post(self.url, {'file': junk}, format='multipart'),
        ]
        self.assertEqual([r.status_code for r in responses], [status.HTTP_400_BAD_REQUEST] * 6)
        with patch('apps.stats.views.MAX_FILE_SIZE', 10):
            self.assertEqual(self.upload().status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse(StatsBook.objects.exists())

    def test_delete(self):
        self.upload()
        self.assertEqual(self.client.delete(self.url).status_code, status.HTTP_204_NO_CONTENT)
        self.assertEqual(self.client.get(self.url).status_code, status.HTTP_404_NOT_FOUND)
        self.assertFalse(StatsBookSkater.objects.exists())

    def test_readers_can_only_read(self):
        self.upload()
        self.set_token_for(self.readonly_user)
        self.assertEqual(self.client.get(self.url).status_code, status.HTTP_200_OK)
        self.assertEqual(self.upload().status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(self.client.delete(self.url).status_code, status.HTTP_403_FORBIDDEN)

    def test_other_tenants_game_is_not_found(self):
        game = self.create_game(self.nantes, self.antwerp, tenant=self.tenant_away)
        for game_id in (game.id, 'x'):
            url = f'/api/stats/statsbooks/?gameId={game_id}'
            with self.subTest(url=url):
                self.assertEqual(self.client.get(url).status_code, status.HTTP_404_NOT_FOUND)
                self.assertEqual(self.upload(url=url).status_code, status.HTTP_404_NOT_FOUND)

    def test_jams(self):
        self.upload()
        response = self.client.get(self.jams_url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        jam_1, jam_2, jam_3 = response.data
        self.assertEqual(jam_1, {
            'period': 1, 'jamNumber': 1, 'lead': 2,
            # The StatsBook's home team is team 2
            'team1': {
                'score': 4, 'isStarPass': False, 'otherPenalties': [],
                'jammer': {'derbyNumber': '1', 'derbyName': 'Away Jammer', 'penalties': []},
                'blockers': [{'derbyNumber': '5', 'derbyName': 'Away Pivot', 'penalties': [], 'isPivot': True}],
            },
            'team2': {
                'score': 7, 'isStarPass': False, 'otherPenalties': [],
                'jammer': {'derbyNumber': '1', 'derbyName': 'Home Jammer', 'penalties': []},
                'blockers': [
                    {'derbyNumber': '02', 'derbyName': 'Home Pivot', 'penalties': [], 'isPivot': True},
                    {'derbyNumber': '3', 'derbyName': 'Home Blocker', 'penalties': ['B'], 'isPivot': False}],
            },
        })
        # After a star pass the original jammer stays the jammer; lead counts even when it is lost
        self.assertEqual((jam_2['lead'], jam_2['team1']['isStarPass'], jam_2['team2']['isStarPass']),
                         (1, False, True))
        self.assertEqual(jam_2['team2']['jammer']['derbyNumber'], '1')
        # No lead, a fourth blocker for a pivot, and a penalty for somebody not in the line-up
        self.assertEqual((jam_3['period'], jam_3['jamNumber'], jam_3['lead']), (2, 1, 0))
        self.assertEqual([(b['derbyNumber'], b['isPivot'], b['penalties']) for b in jam_3['team2']['blockers']],
                         [('3', False, ['X'])])
        self.assertEqual([(s['derbyNumber'], s['penalties']) for s in jam_3['team1']['otherPenalties']],
                         [('1', ['C'])])

    def test_jams_list_all_penalties_of_a_skater_in_order(self):
        self.upload({'Penalties': {'C4': 'X', 'C5': 1, 'D4': 'P', 'D5': 1}})
        blockers = self.client.get(self.jams_url).data[0]['team2']['blockers']
        self.assertEqual(blockers[1]['penalties'], ['B', 'X', 'P'])

    def test_jams_without_scores_have_a_jammer_but_no_known_lead(self):
        self.upload({'Lineups': {'AA7': 3, 'AC7': '1'}})
        jam = self.client.get(self.jams_url).data[2]
        self.assertEqual((jam['jamNumber'], jam['lead']), (3, None))
        self.assertEqual(jam['team1']['jammer']['derbyNumber'], '1')
        self.assertIsNone(jam['team2']['jammer'])

    def test_jams_take_few_queries(self):
        self.upload()
        with self.assertNumQueries(9):
            self.client.get(self.jams_url)

    def test_jams_access(self):
        self.assertEqual(self.client.get(self.jams_url).status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.get('/api/stats/statsbooks/jams/').status_code, status.HTTP_400_BAD_REQUEST)
        self.upload()
        other = self.create_game(self.nantes, self.antwerp, tenant=self.tenant_away)
        StatsBook.objects.create(game=other, file_name='other.xlsx')
        for game_id in (other.id, 'x'):
            response = self.client.get(f'/api/stats/statsbooks/jams/?gameId={game_id}')
            self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.post(self.jams_url).status_code, status.HTTP_405_METHOD_NOT_ALLOWED)
        self.set_token_for(self.readonly_user)
        self.assertEqual(self.client.get(self.jams_url).status_code, status.HTTP_200_OK)
