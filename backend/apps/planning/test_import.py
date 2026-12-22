"""Planning: importing officials and rosters from a public master sheet (the network is replaced by sample rows)."""
import datetime
from unittest import mock

from rest_framework import status

from . import sheets
from .models import Charter, CharterSkater, Event, Official, OfficialApplication, PlannedGame, RosterEntry
from .test_officials import OfficialsTestCase
from .tests import BASE

SHEET_URL = 'https://docs.google.com/spreadsheets/d/1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789/edit?usp=sharing'
TABS = [('General Info', '1'), ('Officials responses', '2'), ('Team Rosters', '3')]

# Header names as in the real form; the answers are made up.
OFFICIAL_HEADER = [
    'Timestamp', 'Email Address', 'Antwerp Roller Derby encourages everyone to take part...', 'I am from one (or more) marginalised community/group.',
    'Derby Name', 'League Affiliation (if none, type "independent")', 'Phone number + country code (not obligatory)',
    'Officials CV (link or list of experience)', 'I would like to apply as',
    'If you apply for the position of skating official, which position(s) do you prefer?',
    'If you apply for the position of non-skating official (NSO), which position(s) do you prefer?', 'Anything you would like to add?', '',
]
OFFICIAL_ROWS = [
    OFFICIAL_HEADER,
    ['2/10/2026 19:14:25', 'ann@example.com', '', 'Yes', 'Ann Onymous ', 'Antwerp  Roller Derby', '+32 400 00 00 00',
     'https://docs.google.com/spreadsheets/d/CVsheet/edit?usp=drivesdk', 'Skating Official (SO), Non-skating Official (NSO)',
     'HR, IPR, OPR, Alternate', 'Head NSO, Jam Timer, Penalty Lineup Tracker (on paper)', 'Can only do the morning', ''],
    ['2/10/2026 19:19:48', 'bob@example.com', '', 'No', 'Bob', 'independent', '', 'five years of experience', 'Non-skating Official (NSO)',
     'I am not applying as a skating official', 'Scorekeeper, Bogus Position', '', ''],
    ['', '', '', '', 'Empty Row', '', '', '', '', '', '', '', ''],
]
ROSTER_ROWS = [
    ['TEAM ROSTERS - List in order of Skater number Pack of Destruction LEAGUE TEAM COLOR #', 'Antwerp Roller Derby Pack of Destruction Black / Pink Skater #',
     ' Skater Name', 'Select captain', 'Pronouns', 'Wet City Rollers LEAGUE TEAM COLOR #', 'Bergen Roller Derby Wet City Rollers Blue Skater #',
     ' Skater Name', 'Select captain', 'Pronouns', 'TEAM NAME LEAGUE TEAM COLOR #', 'Third Skater #', ' Skater Name', 'Select captain', 'Pronouns'],
    ['1', '030', 'Alpha', 'TRUE', 'She/her', '1', '07', 'Delta', 'FALSE', 'They/them', '1', '', '', 'FALSE', ''],
    ['2', '08', 'Beta', 'FALSE', '', '2', '10', 'Echo', 'FALSE', '', '2', '', '', 'FALSE', ''],
    ['', 'Name', '', '', '', '', '', '', '', '', '', '', '', '', ''],
]


def fake_sheets(rows_by_gid, tabs=TABS, struck=None):
    """The sheet answers with these rows; `struck` is the set of struck-through (row, column) cells of every IGRF tab."""
    patcher = mock.patch.multiple(
        'apps.planning.views.sheets', fetch_tabs=mock.Mock(return_value=tabs), fetch_rows=mock.Mock(side_effect=lambda _id, gid: rows_by_gid[gid]),
        fetch_igrf=mock.Mock(side_effect=lambda _id, gid: (rows_by_gid[gid], struck)))
    return patcher


class ImportTestCase(OfficialsTestCase):
    def post_import(self, kind, event_id, **extra):
        return self.client.post(f'{BASE}/import/{kind}/', {'eventId': event_id, 'sheetUrl': SHEET_URL, **extra}, format='json')


class OfficialsImportTest(ImportTestCase):
    def test_officials_are_imported_without_the_unwanted_columns(self):
        event = self.make_event()
        with fake_sheets({'2': OFFICIAL_ROWS}):
            response = self.post_import('officials', event['id'])
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertEqual((response.data['status'], response.data['officialsCreated'], response.data['applicationsCreated']), ('ok', 2, 2))
        self.assertTrue(any('Bogus Position' in w for w in response.data['warnings']))
        self.assertTrue(any('Empty Row' in w for w in response.data['warnings']))
        self.assertEqual(response.data['cvTextOnly'], ['Bob'])

        ann = Official.objects.get(derby_name='Ann Onymous')
        self.assertEqual((ann.league_name, ann.cv_url), ('Antwerp Roller Derby', 'https://docs.google.com/spreadsheets/d/CVsheet/edit?usp=drivesdk'))
        application = OfficialApplication.objects.get(official=ann)
        self.assertEqual((application.positions, application.applies_so, application.applies_nso, application.email),
                         (['HR', 'IPR', 'OPR', 'ALT', 'HNSO', 'JT', 'PLT'], True, True, 'ann@example.com'))
        bob = OfficialApplication.objects.get(official__derby_name='Bob')
        self.assertEqual((bob.positions, bob.applies_so, bob.applies_nso), (['SK'], False, True))
        # Nothing about the marginalised-community answer, the phone number or a legal name is stored.
        stored = str([vars(o) for o in Official.objects.all()]) + str([vars(a) for a in OfficialApplication.objects.all()])
        self.assertNotIn('+32 400', stored)
        self.assertNotIn('sheetUrl', self.client.get(f'{BASE}/events/?id={event["id"]}').data)

    def test_importing_again_updates_without_overwriting_hand_edits_or_duplicating(self):
        event = self.make_event()
        with fake_sheets({'2': OFFICIAL_ROWS}):
            self.post_import('officials', event['id'])
        ann = Official.objects.get(derby_name='Ann Onymous')
        self.client.put(f'{BASE}/officials/?id={ann.id}', {'leagueName': 'Edited by hand'}, format='json')

        changed = [list(r) for r in OFFICIAL_ROWS]
        changed[1][5] = 'Somewhere Else'
        changed[1][8] = 'Skating Official (SO)'
        changed[1][9] = 'HR'
        changed[1][10] = 'I am not applying as a non-skating official (NSO)'
        changed[1][11] = 'Pronouns later'
        with fake_sheets({'2': changed}):
            response = self.post_import('officials', event['id'])
        self.assertEqual((response.data['officialsCreated'], response.data['applicationsCreated'], response.data['applicationsUpdated']), (0, 0, 1))
        self.assertEqual(Official.objects.count(), 2)
        ann.refresh_from_db()
        self.assertEqual(ann.league_name, 'Edited by hand')
        application = OfficialApplication.objects.get(official=ann)
        self.assertEqual((application.positions, application.applies_nso), (['HR'], False))

    def test_the_same_applicant_in_another_event_becomes_a_separate_official(self):
        spring, autumn = self.make_event('Spring'), self.make_event('Autumn')
        with fake_sheets({'2': OFFICIAL_ROWS}):
            self.post_import('officials', spring['id'])
            response = self.post_import('officials', autumn['id'])
        self.assertEqual((response.data['officialsCreated'], response.data['applicationsCreated']), (2, 2))
        self.assertEqual(Official.objects.filter(derby_name='Ann Onymous').count(), 2)
        self.assertEqual(Official.objects.get(event_id=spring['id'], derby_name='Ann Onymous').applications.get().event_id, spring['id'])

    def test_pronouns_column_is_found_by_header_wherever_it_is(self):
        rows = [['Pronouns (not obligatory)'] + OFFICIAL_HEADER, ['they/them'] + OFFICIAL_ROWS[1]]
        event = self.make_event()
        with fake_sheets({'2': rows}):
            self.post_import('officials', event['id'])
        self.assertEqual(Official.objects.get(derby_name='Ann Onymous').pronouns, 'they/them')

    def test_unreadable_or_unrecognised_sheets_need_manual_review_and_change_nothing(self):
        event = self.make_event()
        response = self.post_import('officials', event['id'], sheetUrl='https://example.com/not-a-sheet')
        self.assertEqual(response.data['status'], 'needs-review')

        with mock.patch('apps.planning.views.sheets.fetch_tabs', side_effect=sheets.SheetProblem('The sheet is private or does not exist.')):
            private = self.post_import('officials', event['id'])
        self.assertEqual((private.status_code, private.data['status']), (200, 'needs-review'))
        self.assertIn('private', private.data['message'])

        with fake_sheets({'2': [['Foo', 'Bar'], ['1', '2']]}):
            unknown = self.post_import('officials', event['id'])
        self.assertEqual(unknown.data['status'], 'needs-review')
        self.assertIn('Derby Name', unknown.data['message'])
        self.assertFalse(Official.objects.exists())

    def test_import_needs_write_access_and_an_event_of_the_active_league(self):
        event = self.make_event()
        self.set_token_for(self.readonly_user)
        self.assertEqual(self.post_import('officials', event['id']).status_code, status.HTTP_403_FORBIDDEN)
        self.set_token_for(self.user)
        self.user.current_tenant = self.tenant_away
        self.user.save()
        self.assertEqual(self.post_import('officials', event['id']).status_code, status.HTTP_404_NOT_FOUND)


class RostersImportTest(ImportTestCase):
    def test_rosters_become_charters_and_new_skaters_are_added_later(self):
        event = self.make_event()
        with fake_sheets({'3': ROSTER_ROWS}):
            response = self.post_import('rosters', event['id'])
        self.assertEqual((response.data['status'], response.data['chartersCreated'], response.data['skatersAdded']), ('ok', 2, 4))
        pod = Charter.objects.get(team_name='Pack of Destruction')
        self.assertEqual(pod.league_name, 'Antwerp Roller Derby')
        alpha = pod.skaters.get(derby_name='Alpha')
        self.assertEqual((alpha.derby_number, alpha.is_captain, alpha.pronouns), ('030', True, 'She/her'))
        self.assertFalse(Charter.objects.filter(team_name__iexact='Team Name').exists())

        extended = [list(r) for r in ROSTER_ROWS]
        extended.insert(3, ['3', '99', 'Gamma', 'FALSE', '', '', '', '', '', '', '', '', '', '', ''])
        CharterSkater.objects.filter(derby_name='Beta').update(derby_number='edited')
        with fake_sheets({'3': extended}):
            again = self.post_import('rosters', event['id'])
        self.assertEqual((again.data['chartersCreated'], again.data['skatersAdded']), (0, 1))
        self.assertEqual(pod.skaters.count(), 3)
        self.assertEqual(pod.skaters.get(derby_name='Beta').derby_number, 'edited')

    def test_a_charter_never_gets_more_than_twenty_skaters(self):
        rows = [ROSTER_ROWS[0]] + [[str(n), str(n), f'Skater {n}', 'FALSE', '', '', '', '', '', '', '', '', '', '', ''] for n in range(1, 23)]
        event = self.make_event()
        with fake_sheets({'3': rows}):
            response = self.post_import('rosters', event['id'])
        self.assertEqual(response.data['skatersAdded'], 20)
        self.assertEqual(len(response.data['skatersSkipped']), 2)

    def test_the_tab_can_be_named_when_it_cannot_be_guessed(self):
        event = self.make_event()
        tabs = TABS + [('Team Rosters 2', '4')]
        with fake_sheets({'3': ROSTER_ROWS, '4': ROSTER_ROWS}, tabs=tabs):
            guess = self.post_import('rosters', event['id'])
            named = self.post_import('rosters', event['id'], tab='Team Rosters 2')
        self.assertEqual(guess.data['status'], 'needs-review')
        self.assertEqual((named.data['status'], named.data['tab']), ('ok', 'Team Rosters 2'))


class ImportRobustnessTest(ImportTestCase):
    def test_a_renamed_official_is_still_recognised_by_the_sheet_name(self):
        event = self.make_event()
        with fake_sheets({'2': OFFICIAL_ROWS}):
            self.post_import('officials', event['id'])
        bob = Official.objects.get(derby_name='Bob')
        self.client.put(f'{BASE}/officials/?id={bob.id}', {'derbyName': 'Bob the Builder'}, format='json')
        with fake_sheets({'2': OFFICIAL_ROWS}):
            self.post_import('officials', event['id'])
        self.assertEqual(Official.objects.filter(derby_name__startswith='Bob').count(), 1)
        self.assertEqual(OfficialApplication.objects.filter(official=bob).count(), 1)

    def test_long_answers_are_shortened_with_a_warning_instead_of_failing(self):
        rows = [list(r) for r in OFFICIAL_ROWS]
        rows[1][5] = 'L' * 300
        event = self.make_event()
        with fake_sheets({'2': rows}):
            response = self.post_import('officials', event['id'])
        self.assertEqual(response.data['status'], 'ok')
        self.assertEqual(len(Official.objects.get(derby_name='Ann Onymous').league_name), 100)
        self.assertTrue(any('shortened' in w for w in response.data['warnings']))

    def test_header_spelling_and_odd_answers_are_tolerated(self):
        header = [h.replace('non-skating', 'Non Skating').replace('Non-skating', 'Non Skating') for h in OFFICIAL_HEADER]
        row = list(OFFICIAL_ROWS[1])
        row[10] = 'None of the above, Jam Timer'
        event = self.make_event()
        with fake_sheets({'2': [header, row]}):
            response = self.post_import('officials', event['id'])
        application = OfficialApplication.objects.get()
        self.assertEqual(application.positions, ['HR', 'IPR', 'OPR', 'ALT', 'JT'])
        self.assertTrue(any('None of the above' in w for w in response.data['warnings']))

    def test_a_gap_in_a_roster_does_not_hide_later_skaters_and_bad_input_is_a_400(self):
        rows = [list(r) for r in ROSTER_ROWS]
        rows.insert(2, ['2', '', '', '', '', '', '', '', '', '', '', '', '', '', ''])
        rows[3][0] = '3'
        event = self.make_event()
        with fake_sheets({'3': rows}):
            response = self.post_import('rosters', event['id'])
        self.assertEqual(Charter.objects.get(team_name='Pack of Destruction').skaters.count(), 2)
        self.assertEqual(response.data['status'], 'ok')
        self.assertEqual(self.post_import('rosters', event['id'], sheetUrl=5).status_code, status.HTTP_400_BAD_REQUEST)

    def test_no_emails_are_imported_for_an_event_past_its_retention(self):
        old = self.client.post(f'{BASE}/events/', {'name': 'Old', 'startDate': '2020-01-01', 'endDate': '2020-01-01'}, format='json').data
        with fake_sheets({'2': OFFICIAL_ROWS}):
            self.post_import('officials', old['id'])
        self.assertEqual(OfficialApplication.objects.count(), 2)
        self.assertFalse(OfficialApplication.objects.exclude(email='').exists())

    def test_tab_names_with_escaped_characters_are_read(self):
        html = 'x items.push({name: "Team Rosters \\u0026 Staff", pageUrl: "u", gid: "42"}); items.push({name: "A\\/B", gid: "7"});'
        with mock.patch('apps.planning.sheets._get', return_value=html):
            self.assertEqual(sheets.fetch_tabs('x' * 25), [('Team Rosters & Staff', '42'), ('A/B', '7')])

    def test_tabs_of_an_uploaded_xlsx_are_read_from_the_editor_page_when_htmlview_fails(self):
        edit = 'x [0,0,\\"11\\",[{\\"1\\":[[0,0,\\"Read Me\\"],[{}]]}]] [1,0,\\"22\\",[{\\"1\\":[[0,0,\\"Team \\u0026 Staff\\"],[{}]]}]]'

        def get(url):
            if url.endswith('/edit'):
                return edit
            raise sheets.SheetProblem('Google answered with an error (500). Try again later.')

        with mock.patch('apps.planning.sheets._get', side_effect=get):
            self.assertEqual(sheets.fetch_tabs('x' * 25), [('Read Me', '11'), ('Team & Staff', '22')])


class CrewedApplicationImportTest(ImportTestCase):
    def setUp(self):
        super().setUp()
        self.event = self.make_event()
        with fake_sheets({'2': OFFICIAL_ROWS}):
            self.post_import('officials', self.event['id'])
        game = self.client.post(f'{BASE}/games/', {'eventId': self.event['id'], 'startTime': '2026-04-12T10:00:00Z'}, format='json').data
        self.ann = Official.objects.get(derby_name='Ann Onymous')
        self.bob = Official.objects.get(derby_name='Bob')
        self.assertEqual(self.assign(game['id'], self.ann.id, 'HR').status_code, status.HTTP_201_CREATED)
        self.changed = [list(r) for r in OFFICIAL_ROWS]
        self.changed[1][9] = 'IPR'  # Ann now only wants IPR
        self.changed[1][12 - 1] = 'Changed my mind'
        self.changed[2][10] = 'Scorekeeper, Jam Timer'  # Bob, who is not in any crew, adds a position

    def test_an_applicant_in_a_crew_is_left_alone_and_the_difference_is_shown(self):
        with fake_sheets({'2': self.changed}):
            response = self.post_import('officials', self.event['id'])
        self.assertEqual(response.data['applicationsUpdated'], 1)  # only Bob
        self.assertEqual(OfficialApplication.objects.get(official=self.bob).positions, ['SK', 'JT'])
        ann = OfficialApplication.objects.get(official=self.ann)
        self.assertIn('HR', ann.positions)
        (conflict,) = response.data['conflicts']
        self.assertEqual((conflict['applicationId'], conflict['official']), (ann.id, 'Ann Onymous'))
        self.assertIn('IPR', conflict['incoming']['positions'])
        self.assertIn('HR', conflict['current']['positions'])

    def test_the_user_can_choose_to_apply_the_update(self):
        with fake_sheets({'2': self.changed}):
            first = self.post_import('officials', self.event['id'])
            application_id = first.data['conflicts'][0]['applicationId']
            chosen = self.post_import('officials', self.event['id'], applyFor=[application_id])
        self.assertEqual(chosen.data['conflicts'], [])
        self.assertNotIn('HR', OfficialApplication.objects.get(official=self.ann).positions)

    def test_an_unchanged_crewed_application_is_no_conflict_and_bad_choices_are_refused(self):
        with fake_sheets({'2': OFFICIAL_ROWS}):
            self.assertEqual(self.post_import('officials', self.event['id']).data['conflicts'], [])
            self.assertEqual(self.post_import('officials', self.event['id'], applyFor='x').status_code, status.HTTP_400_BAD_REQUEST)

    def test_a_withdrawn_applicant_stays_withdrawn_when_the_sheet_is_imported_again(self):
        OfficialApplication.objects.filter(official=self.bob).update(status='withdrawn', status_note='Injured')
        with fake_sheets({'2': self.changed}):
            response = self.post_import('officials', self.event['id'])
        bob = OfficialApplication.objects.get(official=self.bob)
        self.assertEqual((bob.status, bob.status_note, bob.positions), ('withdrawn', 'Injured', ['SK']))
        self.assertEqual(response.data['applicationsKept'], ['Bob'])


def igrf_rows(home=('Alpha', 'Beta'), away=('Delta', 'Echo')):
    """The layout of the WFTDA IGRF tab: labels in column A, home team on the left and visiting team on the right (made-up data)."""
    rows = [
        ['WFTDA Interleague Game Reporting Form (IGRF) Section 1. VENUE & ROSTERS', 'Sporthal Kiel  VENUE NAME  TOURNAMENT/MULTI-DAY EVENT NAME', '', '', '', '', '', '', 'Antwerp  CITY', '', 'Antwerp ST/PRV ', '1 GAME # '],
        ['Date:', '2026-03-08', '', '', '', '', '', '', '10:00 AM', '', 'Suspension:'],
        ['TEAM ROSTERS - List in order of Skater number'], ['H O M E    T E A M'],
        ['LEAGUE', 'Antwerp Roller Derby', '', '', '', '', '', '', 'Crime City Rollers'],
        ['TEAM', 'One Love', '', '', '', '', '', '', 'Crime City'],
        ['COLOR', 'Black', '', '', '', '', '', '', 'Purple'],
        ['# of players', ' Skater #', ' Skater Name', '', '', '', '', '', ' Skater #', ' Skater Name'],
    ]
    for i in range(20):
        rows.append([str(i + 1), f'{i:02d}*' if i == 1 else f'{i:02d}', home[i] if i < len(home) else '', '', '', '', str(i + 1), '', f'{i + 30}', away[i] if i < len(away) else ''])
    rows.append(['Section 2. SCORE & PENALTIES'])
    rows.append(['Head Referee', 'Skate Name:', 'Somebody'])
    return rows


class IgrfImportTest(ImportTestCase):
    TABS = [('Read Me', '1'), ('IGRF', '2'), ('Score', '3')]

    def test_an_igrf_fills_the_charters_the_game_and_its_roster_and_the_venue_only(self):
        event = self.make_event()
        with fake_sheets({'2': igrf_rows()}, tabs=self.TABS):
            response = self.post_import('igrf', event['id'], timeZone='Europe/Brussels')
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        self.assertEqual((response.data['status'], response.data['chartersCreated'], response.data['skatersAdded']), ('ok', 2, 4))
        self.assertEqual(sorted(Charter.objects.values_list('team_name', 'league_name')), [('Crime City', 'Crime City Rollers'), ('One Love', 'Antwerp Roller Derby')])
        game = PlannedGame.objects.get()
        self.assertEqual((game.home_team_name, game.away_team_name, game.venue, game.sequence), ('One Love', 'Crime City', 'Sporthal Kiel', 1))
        self.assertEqual(game.start_time.isoformat(), '2026-03-08T09:00:00+00:00')  # 10:00 local at UTC+1
        self.assertEqual(RosterEntry.objects.filter(game=game, side='home').count(), 2)
        self.assertEqual(RosterEntry.objects.filter(game=game, side='away').count(), 2)
        self.assertTrue(CharterSkater.objects.filter(derby_name='Beta', derby_number='01').exists())  # the "*" is dropped
        self.assertEqual(Event.objects.get(id=event['id']).venue, 'Sporthal Kiel')
        self.assertFalse(Official.objects.exists())  # the officials in the form are never read

    def test_importing_the_igrf_again_updates_the_same_game_and_roster(self):
        event = self.make_event()
        with fake_sheets({'2': igrf_rows()}, tabs=self.TABS):
            self.post_import('igrf', event['id'])
        with fake_sheets({'2': igrf_rows(home=('Alpha',), away=('Delta', 'Echo', 'Foxtrot'))}, tabs=self.TABS):
            response = self.post_import('igrf', event['id'])
        self.assertEqual(PlannedGame.objects.count(), 1)
        self.assertFalse(response.data['gameCreated'])
        self.assertTrue(response.data['rosterKept'])
        self.assertEqual(RosterEntry.objects.filter(side='home').count(), 2)  # an existing roster is not touched by importing again
        self.assertEqual(RosterEntry.objects.filter(side='away').count(), 2)

    def test_importing_again_keeps_the_start_time_and_venue_edited_by_hand(self):
        event = self.make_event()
        with fake_sheets({'2': igrf_rows()}, tabs=self.TABS):
            self.post_import('igrf', event['id'], timeZone='Europe/Brussels')
        PlannedGame.objects.update(venue='Hall B', start_time=datetime.datetime(2026, 3, 8, 15, 0, tzinfo=datetime.timezone.utc))
        with fake_sheets({'2': igrf_rows()}, tabs=self.TABS):
            self.post_import('igrf', event['id'], timeZone='Europe/Brussels')
        game = PlannedGame.objects.get()
        self.assertEqual((game.venue, game.start_time.isoformat()), ('Hall B', '2026-03-08T15:00:00+00:00'))

    def test_the_same_two_teams_meeting_twice_are_two_games(self):
        event = self.make_event()
        second = igrf_rows()
        second[0][11] = '4 GAME # '
        with fake_sheets({'2': igrf_rows()}, tabs=self.TABS):
            self.post_import('igrf', event['id'])
        with fake_sheets({'2': second}, tabs=self.TABS):
            self.post_import('igrf', event['id'])
        self.assertEqual(sorted(PlannedGame.objects.values_list('sequence', flat=True)), [1, 4])

    def test_a_skater_struck_through_in_the_igrf_is_on_the_charter_but_not_in_the_game(self):
        event = self.make_event()
        struck = {(9, 1), (9, 2)}  # Beta's number and derby name
        with fake_sheets({'2': igrf_rows()}, tabs=self.TABS, struck=struck):
            response = self.post_import('igrf', event['id'])
        self.assertEqual((response.data['skatersAdded'], response.data['rosterSkaters']), (4, 3))
        self.assertEqual(response.data['notSkating'], ['One Love: Beta'])
        self.assertTrue(CharterSkater.objects.filter(derby_name='Beta').exists())
        self.assertEqual(list(RosterEntry.objects.filter(side='home').values_list('charter_skater__derby_name', flat=True)), ['Alpha'])

    def test_a_team_in_several_games_of_an_event_keeps_one_charter(self):
        event = self.make_event()
        second = igrf_rows(home=('Alpha', 'Gamma'), away=('Zulu',))
        second[0][11] = '2 GAME # '
        second[5][1] = 'one  LOVE.'  # spelled differently
        second[4][8], second[5][8] = 'Other Rollers', 'Other Team'
        with fake_sheets({'2': igrf_rows()}, tabs=self.TABS):
            self.post_import('igrf', event['id'])
        with fake_sheets({'2': second}, tabs=self.TABS):
            self.post_import('igrf', event['id'])
        self.assertEqual(sorted(Charter.objects.values_list('team_name', flat=True)), ['Crime City', 'One Love', 'Other Team'])
        self.assertEqual(sorted(CharterSkater.objects.filter(charter__team_name='One Love').values_list('derby_name', flat=True)), ['Alpha', 'Beta', 'Gamma'])
        self.assertEqual(PlannedGame.objects.count(), 2)

    def test_a_team_cell_holding_league_and_team_name_matches_the_existing_charter(self):
        event = self.make_event()
        second = igrf_rows(home=('Alpha', 'Gamma'), away=('Zulu',))
        second[0][11] = '2 GAME # '
        second[5][1] = 'Antwerp Roller Derby / One Love'
        second[4][8], second[5][8] = 'Other Rollers', 'Other / Team'
        with fake_sheets({'2': igrf_rows()}, tabs=self.TABS):
            self.post_import('igrf', event['id'])
        with fake_sheets({'2': second}, tabs=self.TABS):
            self.post_import('igrf', event['id'])
        self.assertEqual(sorted(Charter.objects.values_list('team_name', 'league_name')),
                         [('Crime City', 'Crime City Rollers'), ('One Love', 'Antwerp Roller Derby'), ('Team', 'Other')])

    def test_near_identical_and_bracketed_team_names_match_the_existing_charter(self):
        event = self.make_event()
        second = igrf_rows(home=('Alpha', 'Gamma'), away=('Zulu',))
        second[0][11] = '2 GAME # '
        second[5][1] = 'One Love (Antwerp Roller Derby)'
        second[4][8], second[5][8] = 'Crime City Rollers', 'Crime Cty'  # a typo
        with fake_sheets({'2': igrf_rows()}, tabs=self.TABS):
            self.post_import('igrf', event['id'])
        with fake_sheets({'2': second}, tabs=self.TABS):
            self.post_import('igrf', event['id'])
        self.assertEqual(sorted(Charter.objects.values_list('team_name', flat=True)), ['Crime City', 'One Love'])

    def test_when_the_csv_export_fails_the_page_of_the_tab_is_read_and_shows_the_struck_through_skater(self):
        event = self.make_event()
        rows = igrf_rows()
        cells = ''.join(
            '<tr><th>%d</th>%s</tr>' % (r, ''.join('<td%s>%s</td>' % (' class="s9"' if (r, c) in {(10, 1), (10, 2)} else '', v) for c, v in enumerate(row)))
            for r, row in enumerate(rows, start=1))
        page = '<style>.ritz .waffle .s9{text-decoration:line-through;}</style><table><tr><th></th><th>A</th></tr>' + cells + '</table>'
        tab_page = 'items.push({name: "IGRF", pageUrl: "x", gid: "2"});'

        def get(url):
            if '/gviz/' in url:
                raise sheets.SheetProblem('Google answered with an error (500). Try again later.')
            return page if '/htmlview/sheet' in url else tab_page

        with mock.patch('apps.planning.sheets._get', side_effect=get):
            response = self.post_import('igrf', event['id'])
        self.assertEqual(response.data['status'], 'ok', response.data)
        self.assertEqual(response.data['notSkating'], ['One Love: Beta'])

    def test_a_tab_that_is_not_an_igrf_needs_manual_review(self):
        event = self.make_event()
        with fake_sheets({'2': [['nothing', 'here']]}, tabs=self.TABS):
            response = self.post_import('igrf', event['id'])
        self.assertEqual(response.data['status'], 'needs-review')
        self.assertFalse(Charter.objects.exists())

    def test_a_date_that_can_be_read_two_ways_gives_a_warning(self):
        event = self.make_event()
        rows = igrf_rows()
        rows[1][1] = '03/08/2026'
        with fake_sheets({'2': rows}, tabs=self.TABS):
            response = self.post_import('igrf', event['id'])
        self.assertTrue(any('day/month or month/day' in w for w in response.data['warnings']))
        self.assertEqual(PlannedGame.objects.get().start_time.date().isoformat(), '2026-08-03')


def fake_preview(tabs, rows_by_gid):
    return mock.patch.multiple(
        'apps.planning.importer.sheets', fetch_tabs=mock.Mock(return_value=tabs), fetch_rows=mock.Mock(side_effect=lambda _id, gid: rows_by_gid[gid]),
        fetch_igrf=mock.Mock(side_effect=lambda _id, gid: (rows_by_gid[gid], None)))


class ImportPreviewTest(ImportTestCase):
    def preview(self, event, tabs, rows_by_gid):
        with fake_preview(tabs, rows_by_gid):
            return self.client.post(f'{BASE}/import/preview/', {'eventId': event['id'], 'sheetUrl': SHEET_URL}, format='json')

    def test_the_preview_recognises_each_kind_of_tab_and_writes_nothing(self):
        event = self.make_event()
        tabs = [('Read Me', '1'), ('Officials responses', '2'), ('Team Rosters', '3'), ('IGRF', '4')]
        response = self.preview(event, tabs, {'1': [['Welcome']], '2': OFFICIAL_ROWS, '3': ROSTER_ROWS, '4': igrf_rows()})
        self.assertEqual(response.data['status'], 'ok', response.data)
        self.assertEqual([(i['tab'], i['kind']) for i in response.data['items']], [('Officials responses', 'officials'), ('Team Rosters', 'rosters'), ('IGRF', 'igrf')])
        self.assertIn('One Love vs Crime City, game 1, 2026-03-08 10:00, 4 skaters', response.data['items'][2]['summary'])
        self.assertIn('2 applicants, 2 new officials', response.data['items'][0]['summary'])
        self.assertFalse(Charter.objects.exists() or Official.objects.exists())

    def test_a_missing_link_is_not_filled_in_from_anywhere(self):
        event = self.make_event()
        self.assertEqual(self.post_import('officials', event['id'], sheetUrl='').data['status'], 'needs-review')
        self.assertEqual(self.client.post(f'{BASE}/import/preview/', {'eventId': event['id']}, format='json').data['status'], 'needs-review')

    def test_a_sheet_with_nothing_to_import_needs_manual_review(self):
        response = self.preview(self.make_event(), [('Read Me', '1')], {'1': [['Welcome']]})
        self.assertEqual(response.data['status'], 'needs-review')


class ImportPreviewForNewEventTest(ImportTestCase):
    def test_without_an_event_the_preview_proposes_the_most_common_venue_and_the_game_dates(self):
        def game(venue, day):
            rows = igrf_rows()
            rows[0][1] = f'{venue}  VENUE NAME  TOURNAMENT/MULTI-DAY EVENT NAME'
            rows[1][1] = day
            return rows
        tabs = [('IGRF 1', '1'), ('IGRF 2', '2'), ('IGRF 3', '3')]
        rows = {'1': game('Sporthal Kiel', '14/03/2026'), '2': game('Sporthal Kiel', '15/03/2026'), '3': game('Other Rink', '13/03/2026')}
        with fake_preview(tabs, rows):
            response = self.client.post(f'{BASE}/import/preview/', {'sheetUrl': SHEET_URL}, format='json')
        self.assertEqual(response.data['status'], 'ok', response.data)
        self.assertEqual(response.data['proposal'], {'venue': 'Sporthal Kiel', 'startDate': '2026-03-13', 'endDate': '2026-03-15'})
        self.assertTrue(any('Other Rink' in w for w in response.data['warnings']))
        self.assertFalse(Event.objects.exists())


class CharterMatchingTest(ImportTestCase):
    TABS = IgrfImportTest.TABS

    def import_igrf(self, event, rows):
        with fake_sheets({'2': rows}, tabs=self.TABS):
            return self.post_import('igrf', event['id'])

    def with_away(self, team, league='Crime City Rollers'):
        rows = igrf_rows()
        rows[4][8], rows[5][8] = league, team
        return rows

    def test_teams_that_differ_by_a_last_letter_are_not_merged(self):
        event = self.make_event()
        Charter.objects.create(event_id=event['id'], team_name='Crime City A', league_name='Crime City Rollers')
        response = self.import_igrf(event, self.with_away('Crime City B'))
        self.assertEqual((response.data['status'], response.data['chartersCreated']), ('ok', 2))
        self.assertEqual(Charter.objects.get(team_name='Crime City A').skaters.count(), 0)

    def test_a_game_between_two_teams_that_resolve_to_one_charter_is_refused_and_changes_nothing(self):
        event = self.make_event()
        rows = self.with_away('One Love', league='Antwerp Roller Derby')
        response = self.import_igrf(event, rows)
        self.assertEqual(response.data['status'], 'needs-review')
        self.assertFalse(Charter.objects.exists() or PlannedGame.objects.exists())


class ImportBodyTest(ImportTestCase):
    def test_a_body_that_is_not_an_object_is_refused(self):
        for url in (f'{BASE}/import/officials/', f'{BASE}/import/preview/'):
            self.assertEqual(self.client.post(url, [], format='json').status_code, status.HTTP_400_BAD_REQUEST, url)
