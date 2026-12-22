"""Planning: event crews, pinned people, event roles and the rule-based proposal for the games' crews."""
from rest_framework import status

from .models import CrewAssignment, CrewChange, EventCrew, OfficialApplication
from .test_officials import OfficialsTestCase
from .tests import BASE


class CrewTestCase(OfficialsTestCase):
    def setUp(self):
        super().setUp()
        self.event = self.make_event()

    def games(self, *starts):
        return [self.client.post(f'{BASE}/games/', {'eventId': self.event['id'], 'startTime': start}, format='json').data['id'] for start in starts]

    def official(self, name, positions=(), second=()):
        """An official who applied for the positions (first choice) and `second` (prefers another position)."""
        official = self.make_official(name)
        OfficialApplication.objects.create(
            event_id=self.event['id'], official_id=official['id'], applies_so=True, applies_nso=True, positions=[*positions, *second],
            position_levels={**{p: 1 for p in positions}, **{p: 2 for p in second}})
        return official['id']

    def crew(self, name='Crew A'):
        response = self.client.post(f'{BASE}/event-crews/', {'eventId': self.event['id'], 'name': name}, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED, response.data)
        return response.data['id']

    def member(self, crew_id, official_id, position, **extra):
        return self.client.post(f'{BASE}/event-crew-members/', {'crewId': crew_id, 'officialId': official_id, 'position': position, **extra}, format='json')

    def link(self, game_id, crew_id, **extra):
        response = self.client.put(f'{BASE}/game-crews/?gameId={game_id}', {'crewId': crew_id, **extra}, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)

    def proposal(self, **params):
        query = '&'.join(f'{k}={v}' for k, v in {'eventId': self.event['id'], **params}.items())
        response = self.client.get(f'{BASE}/crew-proposal/?{query}')
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        return {item['gameId']: item for item in response.data['games']}

    def accept(self, **body):
        response = self.client.post(f'{BASE}/crew-proposal/accept/', {'eventId': self.event['id'], **body}, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        return response.data

    def who(self, game_id, position):
        return sorted(CrewAssignment.objects.filter(game_id=game_id, position=position).values_list('official_name', flat=True))


class EventCrewsTest(CrewTestCase):
    def test_crews_are_added_renamed_shared_and_removed_and_show_in_the_feed(self):
        first, second = self.crew('Crew A'), self.crew('The Lemon Squad')
        self.assertEqual(self.client.post(f'{BASE}/event-crews/', {'eventId': self.event['id'], 'name': 'crew a'}, format='json').status_code, 400)
        renamed = self.client.put(f'{BASE}/event-crews/?id={first}', {'name': 'Fruit Loops'}, format='json')
        self.assertEqual(renamed.data['name'], 'Fruit Loops')

        ann = self.official('Ann', ['HR'])
        self.assertEqual(self.member(first, ann, 'HR').status_code, 201)
        self.assertEqual(self.member(second, ann, 'HR').status_code, 201)  # shared between crews: "1.5 crews"
        crews = {c['name']: c for c in self.client.get(f'{BASE}/event-crews/?eventId={self.event["id"]}').data}
        self.assertEqual([m['officialName'] for m in crews['Fruit Loops']['members']], ['Ann'])
        self.assertTrue(crews['Fruit Loops']['members'][0]['isHead'])  # HR is a head
        self.assertFalse(self.member(first, self.official('Opal', ['OPR']), 'OPR').data['isHead'])  # nobody else is
        self.assertEqual(len(crews['The Lemon Squad']['members']), 1)

        self.client.delete(f'{BASE}/event-crews/?id={second}')
        feed = self.client.get(f'{BASE}/changes/?eventId={self.event["id"]}').data['changes']
        texts = [c['text'] for c in feed]
        self.assertIn('renamed crew Crew A to Fruit Loops', texts)
        self.assertIn('added Ann as HR (head) in crew Fruit Loops', texts)
        self.assertIn('removed crew The Lemon Squad', texts)
        self.assertTrue(all(c['gameId'] is None and not c['revertible'] for c in feed))
        self.assertEqual(self.client.post(f'{BASE}/crew/revert/', {'changeId': feed[0]['id']}, format='json').status_code, 400)

    def test_members_need_an_applicable_official_and_a_real_place_to_pin(self):
        crew, ann, bob = self.crew(), self.official('Ann', ['OPR']), self.official('Bob', ['OPR'])
        self.assertEqual(self.member(crew, ann, 'STATS').status_code, 400)  # an event role, not a game position
        self.assertEqual(self.member(crew, ann, 'OPR', pinSlot=4).status_code, 400)
        self.assertEqual(self.member(crew, ann, 'OPR', pinSlot=2).status_code, 201)
        self.assertEqual(self.member(crew, bob, 'OPR', pinSlot=2).status_code, 400)  # one pin per place
        self.assertEqual(self.member(crew, ann, 'OPR').status_code, 400)
        OfficialApplication.objects.filter(official_id=bob).update(status='withdrawn')
        self.assertEqual(self.member(crew, bob, 'OPR').status_code, 400)

    def test_event_roles_are_for_the_event_and_do_not_count_as_games_worked(self):
        ann, bob = self.official('Ann', ['OPR']), self.official('Bob', ['OPR'])
        (game,) = self.games('2026-04-12T10:00:00Z')

        def role(code, official):
            return self.client.post(f'{BASE}/event-roles/', {'eventId': self.event['id'], 'role': code, 'officialId': official}, format='json')

        self.assertEqual(role('THREF', ann).data['slot'], 1)
        self.assertEqual(role('THREF', bob).status_code, 400)  # one tournament head referee
        self.assertEqual(role('STATS', ann).status_code, 201)
        self.assertEqual(role('STATS', bob).data['slot'], 2)
        self.assertEqual(role('GTO', bob).status_code, 400)
        totals = {r['name']: r for r in self.client.get(f'{BASE}/crew/totals/?eventId={self.event["id"]}').data}
        self.assertEqual(totals['Ann']['gamesWorked'], 0)
        # A tournament head can still be put in a game position such as OPR, and that counts.
        self.assertEqual(self.assign(game, ann, 'OPR').status_code, 201)
        totals = {r['name']: r for r in self.client.get(f'{BASE}/crew/totals/?eventId={self.event["id"]}').data}
        self.assertEqual(totals['Ann']['gamesWorked'], 1)

    def test_an_event_role_moved_to_another_role_gets_a_place_that_role_has(self):
        ann, bob = self.official('Ann', ['OPR']), self.official('Bob', ['OPR'])

        def post(code, official):
            return self.client.post(f'{BASE}/event-roles/', {'eventId': self.event['id'], 'role': code, 'officialId': official}, format='json')

        post('STATS', ann), post('STATS', bob)
        head = post('THREF', ann).data
        moved = self.client.put(f'{BASE}/event-roles/?id={head["id"]}', {'role': 'STATS'}, format='json')
        self.assertEqual(moved.status_code, 400)  # Ann has STATS already
        carol = self.official('Carol', ['OPR'])
        other = post('THNSO', carol).data
        self.assertEqual(other['slot'], 1)
        moved = self.client.put(f'{BASE}/event-roles/?id={other["id"]}', {'role': 'STATS'}, format='json')
        self.assertEqual((moved.status_code, moved.data['role'], moved.data['slot']), (200, 'STATS', 3))

    def test_game_pins_changes_are_in_the_feed_and_choosing_a_crew_keeps_the_pins(self):
        crew, other, ann = self.crew(), self.crew('Crew B'), self.official('Ann', ['HR'])
        (game,) = self.games('2026-04-12T10:00:00Z')
        self.link(game, crew, pins=[{'position': 'HR', 'slot': 1, 'officialId': ann}])
        self.link(game, other)  # only the crew is sent
        self.assertEqual(self.client.get(f'{BASE}/game-crews/?eventId={self.event["id"]}').data[0]['pins'][0]['officialId'], ann)
        texts = [c['text'] for c in self.client.get(f'{BASE}/changes/?eventId={self.event["id"]}').data['changes']]
        self.assertTrue(any('pins' in t for t in texts), texts)

    def test_a_proposal_with_nonsense_game_ids_is_a_clean_400_or_ignored(self):
        game = self.games('2026-04-12T10:00:00Z')[0]
        for body in ({'gameIds': [[1], {'a': 1}, game]}, {'items': [{'gameId': [1], 'position': {}, 'slot': [2]}, {'gameId': game, 'position': 'HR', 'slot': 1}]}):
            response = self.client.post(f'{BASE}/crew-proposal/accept/', {'eventId': self.event['id'], **body}, format='json')
            self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)


class ProposalTest(CrewTestCase):
    def test_four_oprs_rotate_over_three_places_and_accepting_goes_through_the_history(self):
        crew = self.crew()
        for name in 'ABCD':
            self.member(crew, self.official(name, ['OPR']), 'OPR')
        games = self.games(*[f'2026-04-12T{10 + n}:00:00Z' for n in range(4)])
        for game in games:
            self.link(game, crew)
        proposal = self.proposal()
        self.assertEqual(CrewAssignment.objects.count(), 0)  # a proposal saves nothing
        self.assertEqual([len(proposal[g]['places']) for g in games], [3, 3, 3, 3])
        self.assertEqual({p['source'] for g in games for p in proposal[g]['places']}, {'rotation'})

        result = self.accept(gameIds=games)
        self.assertEqual((result['applied'], result['skipped']), (12, []))
        rested = [({'A', 'B', 'C', 'D'} - set(self.who(g, 'OPR'))) for g in games]
        self.assertEqual(sorted(next(iter(r)) for r in rested), ['A', 'B', 'C', 'D'])  # everybody sits out once: three games each
        change = CrewChange.objects.filter(game_id=games[0]).first()
        self.assertEqual(change.action, 'add')
        revert = self.client.post(f'{BASE}/crew/revert/', {'changeId': change.id}, format='json')
        self.assertEqual(revert.status_code, status.HTTP_200_OK, revert.data)
        self.assertEqual(CrewAssignment.objects.filter(game_id=games[0]).count(), 2)

    def test_first_choice_before_second_and_never_someone_who_is_not_applying(self):
        crew = self.crew()
        first, second, no = self.official('First', ['HR']), self.official('Second', [], ['HR']), self.official('No', ['JT'])
        for official in (second, first, no):
            self.member(crew, official, 'HR')
        games = self.games('2026-04-12T10:00:00Z', '2026-04-12T11:00:00Z')
        for game in games:
            self.link(game, crew)
        proposal = self.proposal()
        names = [proposal[g]['places'][0]['officialName'] for g in games]
        self.assertEqual(names, ['First', 'First'])  # the second choice only plays when needed, and 'No' never
        self.assertEqual(proposal[games[0]]['places'][0]['choice'], 'first')

    def test_a_game_can_pin_a_person_and_old_crew_pins_are_ignored(self):
        crew = self.crew()
        ann, bob, cat, dan = (self.official(n, ['OPR']) for n in ('Ann', 'Bob', 'Cat', 'Dan'))
        self.member(crew, ann, 'OPR', pinSlot=1)  # set by an older version; the screen can no longer show it
        for official in (bob, cat, dan):
            self.member(crew, official, 'OPR')
        g1, g2 = self.games('2026-04-12T10:00:00Z', '2026-04-12T11:00:00Z')
        self.link(g1, crew)
        self.link(g2, crew, pins=[{'position': 'OPR', 'slot': 1, 'officialId': dan}])
        proposal = self.proposal()

        def place(game, slot):
            return next(p for p in proposal[game]['places'] if p['position'] == 'OPR' and p['slot'] == slot)

        self.assertEqual(place(g1, 1)['source'], 'rotation')
        self.assertEqual((place(g2, 1)['officialName'], place(g2, 1)['source']), ('Dan', 'pin'))

    def test_an_official_is_not_planned_on_more_than_three_games_in_a_row_if_someone_else_can(self):
        crew = self.crew()
        head, backup = self.official('Head', ['HR']), self.official('Backup', [], ['HR'])
        self.member(crew, head, 'HR')
        self.member(crew, backup, 'HR')
        games = self.games(*[f'2026-04-12T{9 + n}:00:00Z' for n in range(5)])
        for game in games:
            self.link(game, crew)
        proposal = self.proposal()
        self.assertEqual([proposal[g]['places'][0]['officialName'] for g in games], ['Head', 'Head', 'Head', 'Backup', 'Head'])

    def test_with_two_crews_the_first_game_alternates_between_days_and_games_without_a_crew_are_left_alone(self):
        a, b = self.crew('Crew A'), self.crew('Crew B')
        self.member(a, self.official('Ann', ['HR']), 'HR')
        self.member(b, self.official('Bob', ['HR']), 'HR')
        day1 = self.games('2026-04-12T10:00:00Z', '2026-04-12T12:00:00Z')
        day2 = self.games('2026-04-13T10:00:00Z', '2026-04-13T12:00:00Z')
        self.assertEqual(self.proposal(), {})  # no crew chosen: filled by hand
        proposal = self.proposal(assignCrews=1)
        self.assertEqual([proposal[g]['crewName'] for g in day1 + day2], ['Crew A', 'Crew B', 'Crew B', 'Crew A'])
        self.assertTrue(all(proposal[g]['crewSuggested'] for g in day1 + day2))
        self.accept(gameIds=day1 + day2, assignCrews=True)
        links = {g['gameId']: g['crewId'] for g in self.client.get(f'{BASE}/game-crews/?eventId={self.event["id"]}').data}
        self.assertEqual([links[g] for g in day1 + day2], [a, b, b, a])
        self.assertEqual(self.who(day2[0], 'HR'), ['Bob'])
        # Swapping a game to the other crew is free.
        self.link(day1[0], b)
        self.assertEqual(self.proposal(replace=1)[day1[0]]['places'][0]['officialName'], 'Bob')

    def test_only_empty_places_are_proposed_unless_replacing_and_a_single_place_can_be_accepted(self):
        crew = self.crew()
        ann, bob, cat = self.official('Ann', ['HR']), self.official('Bob', ['HR']), self.official('Cat', ['IPR'])
        self.member(crew, ann, 'HR', pinSlot=1)
        self.member(crew, cat, 'IPR')
        (game,) = self.games('2026-04-12T10:00:00Z')
        self.link(game, crew)
        self.assertEqual(self.assign(game, bob, 'HR').status_code, 201)  # filled by hand
        self.assertEqual([p['position'] for p in self.proposal()[game]['places']], ['IPR'])
        replacing = self.proposal(replace=1)[game]['places']
        self.assertEqual([(p['position'], p['officialName'], p['action']) for p in replacing], [('HR', 'Ann', 'replace'), ('IPR', 'Cat', 'add')])
        place = replacing[0]
        stale = self.accept(items=[{'gameId': game, 'position': 'HR', 'slot': 1, 'officialId': bob}], replace=True)
        self.assertEqual((stale['applied'], len(stale['skipped'])), (0, 1))
        done = self.accept(items=[{'gameId': game, 'position': 'HR', 'slot': 1, 'officialId': place['officialId']}], replace=True)
        self.assertEqual(done['applied'], 1)
        self.assertEqual(self.who(game, 'HR'), ['Ann'])
        change = CrewChange.objects.filter(game_id=game).latest('id')
        self.assertEqual((change.action, change.before['officialName']), ('change', 'Bob'))

    def test_crews_and_proposals_stay_inside_the_active_league(self):
        crew = self.crew()
        self.user.current_tenant = self.tenant_away
        self.user.save()
        self.assertEqual(self.client.get(f'{BASE}/event-crews/?id={crew}').status_code, 404)
        self.assertEqual(self.client.get(f'{BASE}/crew-proposal/?eventId={self.event["id"]}').status_code, 404)
        self.assertEqual(self.client.post(f'{BASE}/event-crew-members/', {'crewId': crew, 'officialId': 1, 'position': 'HR'}, format='json').status_code, 400)

    def test_officials_swapping_places_within_a_position_are_accepted_when_replacing(self):
        crew, ann, bob = self.crew(), self.official('Ann', ['OPR']), self.official('Bob', ['OPR'])
        self.member(crew, bob, 'OPR', pinSlot=1)
        self.member(crew, ann, 'OPR', pinSlot=2)
        (game,) = self.games('2026-04-12T10:00:00Z')
        self.link(game, crew)
        self.assign(game, ann, 'OPR', slot=1)
        self.assign(game, bob, 'OPR', slot=2)
        result = self.accept(gameIds=[game], replace=True)
        self.assertEqual(result['skipped'], [])
        self.assertEqual(list(CrewAssignment.objects.filter(game_id=game, position='OPR').order_by('slot').values_list('official_name', flat=True)), ['Bob', 'Ann'])

    def test_days_follow_the_time_zone_of_the_event_not_utc(self):
        ann = self.official('Ann', ['HR'])
        self.assertEqual(self.client.put(f'{BASE}/events/?id={self.event["id"]}', {'timeZone': 'Mars/Olympus'}, format='json').status_code, 400)
        self.client.put(f'{BASE}/events/?id={self.event["id"]}', {'timeZone': 'Europe/Brussels'}, format='json')
        (late,) = self.games('2026-04-11T23:30:00Z')  # 01:30 on the 12th in Brussels
        self.assign(late, ann, 'HR')
        totals = {r['name']: r for r in self.client.get(f'{BASE}/crew/totals/?eventId={self.event["id"]}').data}
        self.assertEqual(totals['Ann']['gamesPerDay'], {'2026-04-12': 1})


class CrewLineupTest(CrewTestCase):
    """The wizard builds the crews' members from the applications, then fills the games from those crews."""

    def lineup(self, **params):
        query = '&'.join(f'{k}={v}' for k, v in {'eventId': self.event['id'], **params}.items())
        response = self.client.get(f'{BASE}/crew-proposal/?{query}')
        self.assertEqual(response.status_code, status.HTTP_200_OK, response.data)
        return response.data

    def names(self, crew, position):
        return sorted(m['officialName'] for m in crew['members'] if m['position'] == position)

    def test_two_crews_get_separate_people_and_second_choices_only_fill_gaps(self):
        for name in ('Ann', 'Bob', 'Cy', 'Di', 'Ed', 'Flo'):
            self.official(name, ['OPR'])
        self.official('Gus', ['JR'], second=['OPR'])  # a second choice: not needed as an OPR
        data = self.lineup(crews=2)
        first, second = data['crews']
        self.assertEqual(len(self.names(first, 'OPR')), 3)
        self.assertEqual(len(self.names(second, 'OPR')), 3)
        self.assertFalse(set(self.names(first, 'OPR')) & set(self.names(second, 'OPR')))
        self.assertNotIn('Gus', self.names(first, 'OPR') + self.names(second, 'OPR'))
        self.assertEqual([self.names(c, 'JR') for c in data['crews']], [['Gus'], []])
        self.assertIn({'position': 'JR', 'missing': 2}, second['gaps'])
        self.assertTrue(all(c['isNew'] for c in data['crews']))

    def test_sharing_lets_four_opr_applicants_cover_two_crews_but_without_it_a_crew_has_gaps(self):
        for name in ('Ann', 'Bob', 'Cy', 'Di'):
            self.official(name, ['OPR'])
        shared = self.lineup(crews=2, share=1)['crews']
        self.assertEqual([len(self.names(c, 'OPR')) for c in shared], [3, 3])
        separate = self.lineup(crews=2)['crews']
        self.assertEqual([len(self.names(c, 'OPR')) for c in separate], [2, 2])  # shared out evenly, the places left are gaps

    def test_heads_are_never_suggested_and_the_chosen_ones_stay(self):
        ann, bob = self.official('Ann', ['HR', 'OPR']), self.official('Bob', ['HR'])
        first = self.crew('Crew A')
        self.member(first, ann, 'HR')
        data = self.lineup(crews=2, share=1, heads='{"2": {"HR": %d}}' % bob)
        self.assertEqual(self.names(data['crews'][0], 'HR'), ['Ann'])
        self.assertEqual(self.names(data['crews'][1], 'HR'), ['Bob'])
        self.assertIn({'position': 'HNSO', 'missing': 1}, data['crews'][0]['gaps'])
        self.lineup(crews=2, heads='{"1": [1], "2": {"HR": [1]}}')  # nonsense is ignored
        self.assertNotIn('Ann', self.names(data['crews'][0], 'OPR'))  # one position per crew
        self.assertEqual(self.names(data['crews'][1], 'OPR'), ['Ann'])  # sharing lets her work the other crew too

    def test_no_experience_in_the_chosen_position_is_flagged_with_the_position_they_do_have(self):
        ann = self.official('Ann', ['JR'], second=['OPR'])
        self.client.put(f'{BASE}/officials/?id={ann}', {'experience': {'JR': False, 'OPR': True}}, format='json')
        data = self.lineup(crews=1)
        member = [m for m in data['crews'][0]['members'] if m['officialName'] == 'Ann'][0]
        self.assertEqual((member['position'], member['experience'], member['experienceNote']), ('JR', False, 'No JR experience, has OPR experience'))

    def test_cv_text_hints_experience_and_a_manual_setting_wins(self):
        ann = self.official('Ann', ['JT'])
        OfficialApplication.objects.filter(official_id=ann).update(cv_text='Scoreboard operator at many games')
        member = self.lineup(crews=1)['crews'][0]['members'][0]
        self.assertEqual((member['position'], member['experience']), ('JT', None))  # a CV can only show experience, not its absence
        OfficialApplication.objects.filter(official_id=ann).update(cv_text='Jam timer (JT) at many games')
        self.assertTrue(self.lineup(crews=1)['crews'][0]['members'][0]['experience'])
        self.client.put(f'{BASE}/officials/?id={ann}', {'experience': {'JT': False}}, format='json')
        self.assertFalse(self.lineup(crews=1)['crews'][0]['members'][0]['experience'])

    def test_accepting_saves_the_crews_their_members_and_the_game_places(self):
        officials = [self.official(name, ['OPR']) for name in ('Ann', 'Bob', 'Cy', 'Di', 'Ed', 'Flo')]
        head = self.official('Hera', ['HR'])
        first_game, second_game = self.games('2026-05-01T10:00:00', '2026-05-01T12:00:00')
        heads = {'1': {'HR': head}}
        data = self.lineup(crews=2, heads='{"1": {"HR": %d}}' % head)
        self.assertEqual({g['crewSuggested'] for g in data['games']}, {True})
        result = self.accept(gameIds=[first_game, second_game], crews=2, heads=heads)
        self.assertEqual(result['skipped'], [])
        crews = EventCrew.objects.filter(event_id=self.event['id']).order_by('sort_order', 'id')
        self.assertEqual(crews.count(), 2)
        self.assertEqual(sorted(crews[0].members.values_list('position', flat=True)), ['HR', 'OPR', 'OPR', 'OPR'])
        self.assertEqual(crews[1].members.filter(position='OPR').count(), 3)
        self.assertEqual(len(self.who(first_game, 'OPR')), 3)
        self.assertEqual(self.who(first_game, 'HR'), ['Hera'])
        self.assertNotEqual(self.who(first_game, 'OPR'), self.who(second_game, 'OPR'))  # the games use the two crews
        self.assertEqual(len(officials), 6)

    def test_experience_goes_before_choice_when_placing(self):
        self.official('Newbie', ['JT'])
        veteran = self.official('Veteran', [], second=['JT'])
        self.client.put(f'{BASE}/officials/?id={veteran}', {'experience': {'JT': True}}, format='json')
        self.assertEqual(self.names(self.lineup(crews=1)['crews'][0], 'JT'), ['Newbie'])  # a second choice only fills a gap
        second_pass = self.lineup(crews=1, extra=1)['crews'][0]
        self.assertEqual(self.names(second_pass, 'JT'), ['Newbie', 'Veteran'])
        other = self.official('Rookie', ['JT'])
        self.client.put(f'{BASE}/officials/?id={other}', {'experience': {'JT': False}}, format='json')
        self.client.put(f'{BASE}/officials/?id={self.official("Pro", ["JT"])}', {'experience': {'JT': True}}, format='json')
        self.assertEqual(self.names(self.lineup(crews=1)['crews'][0], 'JT'), ['Pro'])  # one JT place: the experienced one of the first choices
