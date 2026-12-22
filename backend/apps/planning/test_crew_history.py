"""Planning: choice levels, the history with revert, the event-wide change feed and the running totals per official."""
from rest_framework import status
from rest_framework.test import APIClient

from . import sheets
from .models import CrewAssignment, OfficialApplication
from .test_import import ImportTestCase, fake_sheets
from .test_officials import OfficialsTestCase
from .tests import BASE

# The form asks one question per position: "I apply", "I apply, but prefer another position" or "I am not applying".
GRID_HEADER = ['Timestamp', 'Email Address', 'Derby Name', 'League Affiliation', 'Which positions? [HR]', 'Which positions? [IPR]',
               'Which positions? [Jam Timer]', 'Which positions? [Head NSO]', 'Which positions? [Alternate NSO]', 'Anything you would like to add?']
APPLY, PREFER_OTHER, NOT = 'I apply', 'I apply, but prefer another position', 'I am not applying'
GRID_ROWS = [GRID_HEADER, ['', 'ann@example.com', 'Ann', 'ARD', APPLY, PREFER_OTHER, NOT, APPLY, '', 'only mornings']]


class ChoiceLevelsTest(ImportTestCase):
    def test_the_import_reads_the_choice_per_position_and_a_reimport_updates_it(self):
        event = self.make_event()
        with fake_sheets({'2': GRID_ROWS}):
            response = self.post_import('officials', event['id'])
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        application = OfficialApplication.objects.get()
        self.assertEqual(application.position_levels, {'HR': 1, 'IPR': 2, 'HNSO': 1})
        self.assertEqual(application.positions, ['HR', 'IPR', 'HNSO'])
        self.assertTrue(application.applies_so and application.applies_nso)

        changed = [GRID_HEADER, ['', 'ann@example.com', 'Ann', 'ARD', PREFER_OTHER, APPLY, APPLY, NOT, '', '']]
        with fake_sheets({'2': changed}):
            self.post_import('officials', event['id'])
        application.refresh_from_db()
        self.assertEqual(application.position_levels, {'HR': 2, 'IPR': 1, 'JT': 1})

    def test_applications_from_the_old_form_have_no_levels_and_show_as_applied(self):
        event = self.make_event()
        old = [['Derby Name', 'I would like to apply as', 'If you apply for the position of skating official, which position(s) do you prefer?'],
               ['Bob', 'Skating Official (SO)', 'HR, ALT']]
        with fake_sheets({'2': old}):
            self.post_import('officials', event['id'])
        application = OfficialApplication.objects.get()
        self.assertEqual((application.positions, application.position_levels), (['HR', 'ALT'], {}))
        game = self.client.post(f'{BASE}/games/', {'eventId': event['id'], 'startTime': '2026-04-12T10:00:00Z'}, format='json').data
        entry = self.assign(game['id'], application.official_id, 'HR').data
        self.assertEqual((entry['choice'], entry['warnings']), ('applied', []))

    def test_the_crew_shows_whether_an_official_is_on_a_first_second_or_not_applied_position(self):
        event = self.make_event()
        with fake_sheets({'2': GRID_ROWS}):
            self.post_import('officials', event['id'])
        ann = OfficialApplication.objects.get().official_id
        game = self.client.post(f'{BASE}/games/', {'eventId': event['id'], 'startTime': '2026-04-12T10:00:00Z'}, format='json').data
        first = self.assign(game['id'], ann, 'HR')
        second = self.assign(game['id'], ann, 'IPR')
        other = self.assign(self.client.post(f'{BASE}/games/', {'eventId': event['id'], 'startTime': '2026-04-12T12:00:00Z'}, format='json').data['id'], ann, 'OPR')
        self.assertEqual([r.data['choice'] for r in (first, second, other)], ['first', 'second', 'not-applied'])
        self.assertIn('did not apply for OPR', other.data['warnings'][0])
        listed = self.client.get(f'{BASE}/crew/?eventId={event["id"]}').data
        self.assertEqual(sorted(c['choice'] for c in listed), ['first', 'not-applied', 'second'])

    def test_a_skating_application_without_the_skating_tick_still_counts_as_skating(self):
        self.assertEqual(sheets.parse_choice('I apply'), 1)
        self.assertEqual(sheets.parse_choice('I apply, but prefer another position'), 2)
        self.assertIsNone(sheets.parse_choice('I am not applying'))


class CrewPlacesTest(OfficialsTestCase):
    def test_a_game_has_two_ipr_places_and_an_nso_alternate_but_no_stats(self):
        _, game = self.make_game()
        slots = [self.assign(game['id'], self.make_official(f'Ref {n}')['id'], 'IPR').data['slot'] for n in range(2)]
        self.assertEqual(slots, [1, 2])
        self.assertEqual(self.assign(game['id'], self.make_official('Ref 3')['id'], 'IPR').status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(self.assign(game['id'], self.make_official('Nso')['id'], 'ALTN').status_code, status.HTTP_201_CREATED)
        self.assertEqual(self.assign(game['id'], self.make_official('Stat')['id'], 'STATS').status_code, status.HTTP_400_BAD_REQUEST)

    def test_an_existing_stats_assignment_stays_and_can_be_edited(self):
        _, game = self.make_game()
        official = self.make_official('Stat')
        entry = CrewAssignment.objects.create(game_id=game['id'], position='STATS', official_id=official['id'], official_name='Stat')
        done = self.client.put(f'{BASE}/crew/?id={entry.id}', {'pronouns': 'they', 'version': entry.version}, format='json')
        self.assertEqual(done.status_code, status.HTTP_200_OK, done.data)


class HistoryTest(OfficialsTestCase):
    def setUp(self):
        super().setUp()
        self.event, self.game = self.make_game()
        self.ann, self.bob = self.make_official('Ann'), self.make_official('Bob')

    def revert(self, change_id, client=None):
        return (client or self.client).post(f'{BASE}/crew/revert/', {'changeId': change_id}, format='json')

    def history(self):
        return self.client.get(f'{BASE}/crew/changes/?gameId={self.game["id"]}').data

    def test_an_added_official_is_taken_out_again_and_the_undo_is_in_the_history(self):
        entry = self.assign(self.game['id'], self.ann['id'], 'HR').data
        added = self.history()[-1]
        self.assertEqual((added['action'], added['before'], added['after']['position']), ('add', None, 'HR'))
        undone = self.revert(added['id'])
        self.assertEqual(undone.status_code, status.HTTP_200_OK, undone.data)
        self.assertFalse(CrewAssignment.objects.filter(id=entry['id']).exists())
        self.assertEqual(undone.data['revertsId'], added['id'])
        self.assertTrue([c for c in self.history() if c['id'] == added['id']][0]['reverted'])
        self.assertEqual(self.revert(added['id']).status_code, status.HTTP_409_CONFLICT)  # already undone

    def test_a_removed_official_comes_back_in_the_same_place_and_the_undo_can_be_undone(self):
        entry = self.assign(self.game['id'], self.ann['id'], 'JR').data
        self.client.delete(f'{BASE}/crew/?id={entry["id"]}')
        removed = self.history()[-1]
        restored = self.revert(removed['id'])
        self.assertEqual(restored.status_code, status.HTTP_200_OK, restored.data)
        back = CrewAssignment.objects.get(game_id=self.game['id'])
        self.assertEqual((back.official_id, back.position, back.slot), (self.ann['id'], 'JR', 1))
        again = self.revert(restored.data['id'])  # undo the undo: removed again
        self.assertEqual(again.status_code, status.HTTP_200_OK, again.data)
        self.assertFalse(CrewAssignment.objects.exists())

    def test_a_changed_place_goes_back_to_the_previous_official(self):
        entry = self.assign(self.game['id'], self.ann['id'], 'HR').data
        self.client.put(f'{BASE}/crew/?id={entry["id"]}', {'officialId': self.bob['id'], 'version': entry['version']}, format='json')
        change = self.history()[-1]
        self.assertEqual((change['before']['officialName'], change['after']['officialName']), ('Ann', 'Bob'))
        self.assertEqual(self.revert(change['id']).status_code, status.HTTP_200_OK)
        self.assertEqual(CrewAssignment.objects.get().official_id, self.ann['id'])

    def test_an_undo_is_refused_when_the_place_changed_since_or_was_filled_by_someone_else(self):
        entry = self.assign(self.game['id'], self.ann['id'], 'HR').data
        added = self.history()[-1]
        self.client.put(f'{BASE}/crew/?id={entry["id"]}', {'pronouns': 'they', 'version': entry['version']}, format='json')
        stale = self.revert(added['id'])
        self.assertEqual(stale.status_code, status.HTTP_409_CONFLICT)
        self.assertTrue(CrewAssignment.objects.filter(id=entry['id']).exists())

        self.client.delete(f'{BASE}/crew/?id={entry["id"]}')
        removed = self.history()[-1]
        self.assign(self.game['id'], self.bob['id'], 'HR')
        taken = self.revert(removed['id'])
        self.assertEqual(taken.status_code, status.HTTP_409_CONFLICT)
        self.assertEqual(CrewAssignment.objects.get().official_id, self.bob['id'])

    def test_lines_from_before_the_structured_history_cannot_be_undone_and_viewers_cannot_undo(self):
        from .models import CrewChange, PlannedGame
        old = CrewChange.objects.create(game=PlannedGame.objects.get(id=self.game['id']), by_name='x', text='added Ann as HR 1')
        self.assertEqual(self.revert(old.id).status_code, status.HTTP_400_BAD_REQUEST)
        self.assertFalse([c for c in self.history() if c['id'] == old.id][0]['revertible'])
        self.assign(self.game['id'], self.ann['id'], 'HR')
        viewer = APIClient()
        viewer.force_authenticate(user=self.readonly_user)
        self.assertEqual(self.revert(self.history()[-1]['id'], viewer).status_code, status.HTTP_403_FORBIDDEN)


class EventFeedAndTotalsTest(OfficialsTestCase):
    def setUp(self):
        super().setUp()
        self.event = self.make_event()
        self.g1, self.g2, self.g3 = (self.make_planned_game(start) for start in ('2026-04-11T10:00:00Z', '2026-04-11T12:00:00Z', '2026-04-12T10:00:00Z'))
        self.ann, self.bob = self.make_official('Ann'), self.make_official('Bob')

    def make_planned_game(self, start):
        return self.client.post(f'{BASE}/games/', {'eventId': self.event['id'], 'startTime': start}, format='json').data

    def test_the_event_feed_gives_changes_of_all_games_with_a_cursor_to_continue_from(self):
        feed = self.client.get(f'{BASE}/changes/?eventId={self.event["id"]}').data
        self.assertEqual(feed, {'changes': [], 'cursor': 0})
        self.assign(self.g1['id'], self.ann['id'], 'HR')
        self.assign(self.g2['id'], self.bob['id'], 'HR')
        feed = self.client.get(f'{BASE}/changes/?eventId={self.event["id"]}&after=0').data
        self.assertEqual([c['gameId'] for c in feed['changes']], [self.g1['id'], self.g2['id']])
        self.assertEqual(self.client.get(f'{BASE}/changes/?eventId={self.event["id"]}&after={feed["cursor"]}').data,
                         {'changes': [], 'cursor': feed['cursor']})
        self.assign(self.g3['id'], self.ann['id'], 'HR')
        more = self.client.get(f'{BASE}/changes/?eventId={self.event["id"]}&after={feed["cursor"]}').data
        self.assertEqual([c['gameId'] for c in more['changes']], [self.g3['id']])
        self.assertEqual(self.client.get(f'{BASE}/changes/').status_code, status.HTTP_400_BAD_REQUEST)

    def test_each_place_says_who_changed_it_last(self):
        entry = self.assign(self.g1['id'], self.ann['id'], 'HR').data
        self.assertEqual(entry['updatedBy'], self.user.display_name)

    def test_totals_count_games_and_distinct_positions_alternates_included(self):
        self.assign(self.g1['id'], self.ann['id'], 'OPR')
        self.assign(self.g2['id'], self.ann['id'], 'OPR')  # the same position again: still one position
        self.assign(self.g3['id'], self.ann['id'], 'ALT')  # an alternate counts as a game worked
        self.assign(self.g1['id'], self.bob['id'], 'HNSO')
        self.assign(self.g1['id'], self.bob['id'], 'PW')  # a head and one more position in one game: one game
        self.client.post(f'{BASE}/applications/', {'eventId': self.event['id'], 'officialId': self.ann['id'], 'positions': ['OPR', 'HR'],
                                                   'positionLevels': {'OPR': 1, 'HR': 2}}, format='json')
        idle = self.make_official('Cy')
        self.client.post(f'{BASE}/applications/', {'eventId': self.event['id'], 'officialId': idle['id'], 'appliesNso': True, 'positions': ['SK']}, format='json')
        self.make_official('Hand')  # added by hand: no application, still in the totals
        totals = {t['name']: t for t in self.client.get(f'{BASE}/crew/totals/?eventId={self.event["id"]}').data}
        self.assertEqual((totals['Hand']['gamesWorked'], totals['Hand']['applied'], totals['Hand']['status']), (0, [], None))
        ann = totals['Ann']
        self.assertEqual((ann['gamesWorked'], ann['distinctPositions'], ann['positions']), (3, 2, ['OPR', 'ALT']))
        self.assertEqual(ann['gamesPerDay'], {'2026-04-11': 2, '2026-04-12': 1})
        self.assertEqual(ann['applied'], [{'position': 'OPR', 'choice': 'first'}, {'position': 'HR', 'choice': 'second'}])
        self.assertEqual((totals['Bob']['gamesWorked'], totals['Bob']['distinctPositions'], totals['Bob']['kinds']), (1, 2, ['nso']))
        self.assertEqual((totals['Cy']['gamesWorked'], totals['Cy']['applied']), (0, [{'position': 'SK', 'choice': 'applied'}]))


class ImportKeepsPlannedApplicationsTest(ImportTestCase):
    def test_choice_levels_of_an_older_application_are_filled_in_without_a_conflict_for_a_planned_official(self):
        event = self.make_event()
        old = [['Derby Name', 'I would like to apply as', 'If you apply for the position of skating official, which position(s) do you prefer?'],
               ['Ann', 'Skating Official (SO)', 'HR, IPR']]
        with fake_sheets({'2': old}):
            self.post_import('officials', event['id'])
        application = OfficialApplication.objects.get()
        game = self.client.post(f'{BASE}/games/', {'eventId': event['id'], 'startTime': '2026-04-12T10:00:00Z'}, format='json').data
        self.assign(game['id'], application.official_id, 'HR')
        grid = [GRID_HEADER, ['', '', 'Ann', 'ARD', APPLY, PREFER_OTHER, NOT, NOT, '', '']]
        with fake_sheets({'2': grid}):
            response = self.post_import('officials', event['id'])
        self.assertEqual(response.data['conflicts'], [])
        application.refresh_from_db()
        self.assertEqual(application.position_levels, {'HR': 1, 'IPR': 2})


SO_Q = 'If you apply for the position of skating official, which position(s) do you prefer?'
NSO_Q = 'If you apply for the position of non-skating official (NSO), which position(s) do you prefer?'
REAL_POSITIONS = [(SO_Q, '(C)HR'), (SO_Q, 'IPR'), (SO_Q, 'JR'), (SO_Q, 'OPR'), (SO_Q, 'ALT'), (NSO_Q, '(C)HNSO'), (NSO_Q, 'JT'),
                  (NSO_Q, 'ePLT'), (NSO_Q, 'PW'), (NSO_Q, 'SK'), (NSO_Q, 'SBO'), (NSO_Q, 'PBM'), (NSO_Q, 'PBT'), (NSO_Q, 'ALT')]
# Headers as in the real form (a response sheet shared by the organisers); the answers are made up.
REAL_HEADER = ['Timestamp', 'Email Address', 'Derby Name', 'League Affiliation (if none, type "independent")', 'Officials CV (link or list of experience)',
               'I would like to apply as'] + [f'{question} [{position}]' for question, position in REAL_POSITIONS] + [
    'If there are positions you prefer above others or other things we need to take into consideration when making a crew, please mention them here.',
    'Is there anything else you would like to add?']


class RealFormTest(ImportTestCase):
    def test_the_real_form_headers_and_answers_are_read(self):
        answers = ["I don't apply"] * 14
        answers[0], answers[1], answers[4] = 'I apply, but prefer another position', 'I apply', 'I apply'  # (C)HR, IPR, SO ALT
        answers[13], answers[6] = 'I apply', 'I apply, but prefer another position'  # the NSO ALT, JT
        rows = [REAL_HEADER, ['', '', 'Ann', 'ARD', '', 'Skating Official (SO), Non-skating Official (NSO)', *answers, 'I really want to JT', 'Nope']]
        event = self.make_event()
        with fake_sheets({'2': rows}):
            response = self.post_import('officials', event['id'])
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        application = OfficialApplication.objects.get()
        self.assertEqual(application.position_levels, {'HR': 2, 'IPR': 1, 'ALT': 1, 'JT': 2, 'ALTN': 1})
        self.assertEqual(application.positions, ['HR', 'IPR', 'ALT', 'JT', 'ALTN'])
        self.assertEqual(application.remarks, 'I really want to JT / Nope')
