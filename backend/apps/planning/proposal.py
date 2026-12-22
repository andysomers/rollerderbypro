"""
The proposal for the games' crews, worked out from the event crews. Rule-based (no AI), and only ever a suggestion.

Per game, in the order they are played:
1. Pinned people first: a place pinned on the crew member, unless the game has its own pin for that place (a game pin with no official
   clears the crew's pin for that game).
2. The other places are filled position by position from the crew's members of that position, never with someone who is not applying
   for it. Preference: someone who is not already on three games in a row that day, then experience in the position (experienced, unknown, none), then first choice before second choice, then whoever
   has worked the fewest games, then whoever has rested the longest, then the order the members were added in. This rotates a crew's
   extra people (four OPRs over three places) and spreads the games evenly.
3. One official fills one place per game (a head could also take one more, but the proposal never combines).

Games without a crew are skipped (filled by hand), unless `assign_crews` is set: then they get a suggested crew, handed round per day
so that with two crews each starts the first game on alternating days. All of this is loose: nothing is refused and everything can be
changed by hand afterwards. A tournament head role (THREF, THNSO, STATS) is never used here and never counts as a game worked.
"""
from collections import defaultdict


from types import SimpleNamespace

from .crewbuilder import RANK, build_lineup, choice_of, lineup_data
from .experience import experience_note, experience_rank
from .models import CrewAssignment, EventCrew, EventCrewMember, GameCrew, Official, OfficialApplication, PlannedGame
from .positions import POSITIONS, SLOTS

MAX_IN_A_ROW = 3


def suggested_crews(games, crews, links, event):
    """{game id: crew} for the games without a crew: handed round within each day, the starting crew moving on every day."""
    suggestions, days = {}, {}
    for game in games:
        day = event.local_day(game.start_time)
        days.setdefault(day, []).append(game)
    for day_index, day in enumerate(sorted(days)):
        for number, game in enumerate(days[day]):
            if game.id not in links:
                suggestions[game.id] = crews[(number + day_index) % len(crews)]
    return suggestions


def build_proposal(event, replace=False, assign_crews=False, game_ids=None, crews=None, share=False, extra=0, heads=None):
    """What the crews of the event's games could look like.

    By default only empty places are proposed and what is planned already stays (and counts towards the totals). With `replace` the
    places the crew can fill are proposed afresh, so a different person there shows as a replacement. Returns a list with one item per
    game that has a crew: {gameId, crewId, crewName, crewSuggested, places: [...]}, where every place is
    {position, slot, officialId, officialName, pronouns, choice, experience, experienceNote, source ('pin' or 'rotation'),
    action ('add' or 'replace'), current}.

    With `crews` (a number) the members of that many crews are worked out from the applications first (see crewbuilder.py; `replace` then also
    rebuilds the members, `heads` sets each crew's HR and HNSO) and the games are filled from those crews, a crew without an id being new.
    Games without a crew always get a suggested one then. Answers {crews: [lineup of each crew, empty without `crews`], games: [...]}.
    """
    games = list(PlannedGame.objects.filter(event=event).order_by('start_time', 'sequence', 'id'))
    lineup = []
    crew_count, crews = crews, {c.id: c for c in EventCrew.objects.filter(event=event)}
    members = defaultdict(list)
    for member in EventCrewMember.objects.filter(crew__event=event, official__isnull=False).order_by('id'):
        members[member.crew_id].append(member)
    team = None  # the crews the lineup is made for: the only ones a game without a crew can be given
    if crew_count:
        assign_crews = True
        team, built, gaps, lineup_pool, lineup_applications = build_lineup(event, crew_count, share, extra, replace, heads)
        for crew in team:
            crews[crew.id] = crew
            members[crew.id] = [SimpleNamespace(position=m['position'], official_id=m['official_id']) for m in built[crew.id]]
        lineup = lineup_data(team, built, gaps, lineup_pool, lineup_applications)
    links = {link.game_id: link for link in GameCrew.objects.filter(game__event=event)}
    applications = {a.official_id: a for a in OfficialApplication.objects.filter(event=event)}
    pool = {o.id: o for o in Official.objects.filter(event=event)}

    # The crew of each game: the chosen one, or (when asked) a suggestion for the games that have none.
    crew_of, suggested = {}, set()
    for game_id, link in links.items():
        if link.crew_id in crews:
            crew_of[game_id] = crews[link.crew_id]
    if assign_crews:
        usable = [c for c in sorted(team or crews.values(), key=lambda c: (c.sort_order, c.id)) if members[c.id]]
        if usable:
            linked = {game_id for game_id, link in links.items() if link.crew_id in crews}
            for game_id, crew in suggested_crews(games, usable, linked, event).items():
                crew_of[game_id] = crew
                suggested.add(game_id)

    def pins_of(game):
        """{(position, slot): official id or None} for the game's own pins. A crew member's `pin_slot` is ignored: the screen no longer sets it."""
        pins = {}
        for pin in links[game.id].pins if game.id in links else []:
            pins[(pin['position'], pin['slot'])] = pin['officialId']
        return pins

    # What is planned already. With `replace`, the places a crew can fill are cleared first.
    index = {game.id: number for number, game in enumerate(games)}
    entries = defaultdict(list)
    current = {}
    for entry in CrewAssignment.objects.filter(game__event=event):
        entries[entry.game_id].append(entry)
        current[(entry.game_id, entry.position, entry.slot)] = entry
    assigned = [set() for _ in games]  # official ids per game
    played, last = defaultdict(int), {}
    open_games = {game.id for game in games if game.id in crew_of and (game_ids is None or game.id in game_ids)}
    fillable = {}
    for game in games:
        if game.id in open_games:
            positions = {m.position for m in members[crew_of[game.id].id]} | {position for position, _ in pins_of(game)}
            fillable[game.id] = positions if replace else set()
    for game in games:
        for entry in entries[game.id]:
            if entry.official_id and entry.position not in fillable.get(game.id, ()):
                assigned[index[game.id]].add(entry.official_id)
    for number, taken in enumerate(assigned):
        for official_id in taken:
            played[official_id] += 1
            last[official_id] = max(last.get(official_id, -1), number)

    def in_a_row(official_id, number, day):
        count = 0
        for before in range(number - 1, -1, -1):
            if official_id not in assigned[before] or event.local_day(games[before].start_time) != day:
                break
            count += 1
        return count

    def propose(game):
        number, crew = index[game.id], crew_of[game.id]
        day = event.local_day(game.start_time)
        used = set(assigned[number])
        places = []

        def free(position, slot):
            entry = current.get((game.id, position, slot))
            return entry is None or position in fillable[game.id]

        def place(position, slot, official, source):
            application = applications.get(official.id)
            existing = current.get((game.id, position, slot))
            experience = experience_note(official, application, position)
            used.add(official.id)
            assigned[number].add(official.id)
            played[official.id] += 1
            last[official.id] = number
            if existing is not None and existing.official_id == official.id:
                return  # already there
            places.append({
                'position': position, 'slot': slot, 'officialId': official.id, 'officialName': official.derby_name, 'pronouns': official.pronouns,
                'choice': choice_of(application, position), 'source': source, 'experience': experience[0], 'experienceNote': experience[1], 'action': 'replace' if existing is not None else 'add',
                'current': None if existing is None else {'id': existing.id, 'officialId': existing.official_id, 'officialName': existing.official_name,
                                                           'version': existing.version}})

        def usable(official_id):
            application = applications.get(official_id)
            return official_id in pool and (application is None or application.status == OfficialApplication.ACTIVE)

        pins = pins_of(game)
        pinned = set()
        for position, _, _ in POSITIONS:
            for slot in range(1, SLOTS[position] + 1):
                official_id = pins.get((position, slot))
                if official_id is not None and free(position, slot) and official_id not in used and usable(official_id):
                    place(position, slot, pool[official_id], 'pin')
                    pinned.add((position, slot))
        for position, _, _ in POSITIONS:
            candidates = [m for m in members[crew.id] if m.position == position]
            for slot in range(1, SLOTS[position] + 1):
                if (position, slot) in pinned or not free(position, slot):
                    continue
                best = None
                for order, member in enumerate(candidates):
                    official_id = member.official_id
                    choice = choice_of(applications.get(official_id), position)
                    if official_id in used or choice == 'not-applied' or not usable(official_id):
                        continue
                    key = (in_a_row(official_id, number, day) >= MAX_IN_A_ROW, experience_rank(pool[official_id], applications.get(official_id), position),
                           RANK[choice or 'applied'], played[official_id],
                           last.get(official_id, -1), order)
                    if best is None or key < best[0]:
                        best = (key, official_id)
                if best is not None:
                    place(position, slot, pool[best[1]], 'rotation')
        # A place that stays as it is (nobody to propose) keeps its official, who must not be proposed for another place too.
        proposed = {(p['position'], p['slot']) for p in places}
        staying = {e.official_id for e in entries[game.id] if e.position in fillable[game.id] and (e.position, e.slot) not in proposed
                   and e.official_id and not any(p['officialId'] == e.official_id and p['current'] and p['current']['id'] == e.id for p in places)}
        places[:] = [p for p in places if p['officialId'] not in staying]
        places.sort(key=lambda p: ([code for code, _, _ in POSITIONS].index(p['position']), p['slot']))
        return {'gameId': game.id, 'crewId': crew.id, 'crewName': crew.name, 'crewSuggested': game.id in suggested, 'places': places}

    return {'crews': lineup, 'games': [propose(game) for game in games if game.id in open_games]}
