"""Builds the members of the event crews from the officials' applications (rule-based, no AI, only ever a suggestion).

The heads (HR and HNSO) are never suggested: they are chosen by hand per crew and only passed on. Everyone else is placed per position from
the officials who applied for it, so each crew gets as many people per position as a game has places (plus `extra` OPRs to rotate):
1. Existing members stay (unless `replace`, which rebuilds everything but the heads).
2. Within a pass, people with experience in the position go first, then unknown, then no experience (see experience.py).
   First choices (and applications without a level) fill the places before second choices do, so someone's second choice only fills a gap
   that their first-choice position could not fill. The scarcest position goes first.
3. The crews are filled one place at a time in turn, so they stay evenly staffed when there are too few people.
4. Without `share`, an official is in one crew only. With `share` (1.5 crews) the same official may sit in several crews, preferring
   people who are in the fewest crews so far, so sharing only happens when there are not enough officials for separate crews.
In one crew an official has one position. A place nobody applied for stays empty and is reported as a gap. Experience is only flagged
(see experience.py), it never decides who is placed.
"""
from types import SimpleNamespace

from .experience import experience_note, experience_rank
from .models import EventCrew, EventCrewMember, Official, OfficialApplication
from .positions import HEAD_POSITIONS, POSITIONS, SLOTS

RANK = {'first': 0, 'applied': 0, 'second': 1}


def choice_of(application, position):
    """first, second, applied (no level known), not-applied, or None without an application."""
    if application is None:
        return None
    if position not in application.positions:
        return 'not-applied'
    return {1: 'first', 2: 'second'}.get(application.position_levels.get(position), 'applied')


def virtual_crews(existing, count):
    """The crews to work with: the existing ones first, then new ones (negative ids, not saved until the proposal is accepted)."""
    crews = list(existing[:count])
    names = {c.name.lower() for c in existing}
    number = 0
    while len(crews) < count:
        number += 1
        name = f'Crew {number}'
        if name.lower() in names:
            continue
        names.add(name.lower())
        crews.append(SimpleNamespace(id=-(len(crews) + 1), name=name, sort_order=len(crews) + 1, is_new=True))
    return crews


def build_lineup(event, count, share=False, extra=0, replace=False, heads=None):
    """(crews, members): `crews` is a list of crew objects (id, name, is_new); `members` is {crew id: [member]}, a member being
    {position, official_id, source ('existing', 'head' or 'proposed')}. `heads` is {crew number (1-based, as a string): {HR: id, HNSO: id}}.
    Also returns `gaps` {crew id: [{position, missing}]}."""
    existing = list(EventCrew.objects.filter(event=event))
    crews = virtual_crews(existing, count)
    for crew in crews:
        crew.is_new = getattr(crew, 'is_new', False)
    pool = {o.id: o for o in Official.objects.filter(event=event)}
    applications = {a.official_id: a for a in OfficialApplication.objects.filter(event=event)}
    members = {crew.id: [] for crew in crews}
    for member in EventCrewMember.objects.filter(crew__in=[c for c in crews if not c.is_new], official__isnull=False).order_by('id'):
        if member.position in HEAD_POSITIONS or not replace:
            members[member.crew_id].append({'position': member.position, 'official_id': member.official_id, 'source': 'existing'})
    def usable(official_id):
        application = applications.get(official_id)
        return official_id in pool and application is not None and application.status == OfficialApplication.ACTIVE

    for number, crew in enumerate(crews, start=1):  # the heads picked in the options replace those of the crew
        for position, official_id in ((heads or {}).get(str(number)) or {}).items():
            if position in HEAD_POSITIONS and usable(official_id):
                if any(m['position'] == position and m['official_id'] == official_id for m in members[crew.id]):
                    continue  # already the head
                if not share and any(m['official_id'] == official_id for other in crews for m in members[other.id]):
                    continue  # one crew only, unless officials may be shared
                members[crew.id] = [m for m in members[crew.id] if m['position'] != position]
                members[crew.id].append({'position': position, 'official_id': official_id, 'source': 'head'})

    def crews_of(official_id):
        return [crew.id for crew in crews if any(m['official_id'] == official_id for m in members[crew.id])]

    positions = [code for code, _, _ in POSITIONS if code not in HEAD_POSITIONS]
    wanted = {code: SLOTS[code] + (max(0, extra) if code == 'OPR' else 0) for code in positions}  # only OPRs rotate
    applicants = {code: [o for o in pool if usable(o) and choice_of(applications[o], code) not in ('not-applied', None)] for code in positions}
    order = sorted(positions, key=lambda code: len(applicants[code]) / wanted[code])
    for second in (False, True):
        for position in order:
            filling = True
            while filling:
                filling = False
                for crew in crews:
                    if sum(m['position'] == position for m in members[crew.id]) >= wanted[position]:
                        continue
                    best = None
                    for official_id in applicants[position]:
                        choice = choice_of(applications[official_id], position)
                        if (choice == 'second') != second or any(m['official_id'] == official_id for m in members[crew.id]):
                            continue
                        elsewhere = crews_of(official_id)
                        if elsewhere and not share:
                            continue
                        key = (experience_rank(pool[official_id], applications[official_id], position), len(elsewhere),
                               len(applications[official_id].positions), official_id)
                        if best is None or key < best[0]:
                            best = (key, official_id)
                    if best is not None:
                        members[crew.id].append({'position': position, 'official_id': best[1], 'source': 'proposed'})
                        filling = True
    gaps = {crew.id: [] for crew in crews}
    for crew in crews:
        for position in positions:
            missing = SLOTS[position] - sum(m['position'] == position for m in members[crew.id])
            if missing > 0:
                gaps[crew.id].append({'position': position, 'missing': missing})
        for position in sorted(HEAD_POSITIONS):
            if not any(m['position'] == position for m in members[crew.id]):
                gaps[crew.id].append({'position': position, 'missing': 1})
    return crews, members, gaps, pool, applications


def lineup_data(crews, members, gaps, pool, applications):
    """The lineup as the screen shows it: per crew its members (with choice and experience flag) and what is missing."""
    code_order = [code for code, _, _ in POSITIONS]
    result = []
    for crew in crews:
        rows = []
        for member in sorted(members[crew.id], key=lambda m: code_order.index(m['position']) if m['position'] in code_order else len(code_order)):
            official, application = pool[member['official_id']], applications.get(member['official_id'])
            experience, note = experience_note(official, application, member['position'])
            rows.append({'position': member['position'], 'officialId': official.id, 'officialName': official.derby_name, 'pronouns': official.pronouns,
                         'choice': choice_of(application, member['position']), 'source': member['source'], 'experience': experience, 'experienceNote': note})
        result.append({'crewId': crew.id, 'crewName': crew.name, 'isNew': crew.is_new, 'members': rows, 'gaps': gaps[crew.id]})
    return result
