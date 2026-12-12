"""
The jams of a stored StatsBook, as the client shows them: one at a time, with both teams.
"""
from .statsbook_parser import JAMMER, PIVOT

TEAMS = (1, 2)


def serialize_jams(statsbook):
    jams = statsbook.jams.prefetch_related('scores__skater', 'lineups__skater', 'penalties__skater')
    return [_serialize_jam(jam) for jam in jams]


def _serialize_jam(jam):
    scores = list(jam.scores.all())
    leads = [score.skater.team for score in scores if score.is_lead]
    return {
        'period': jam.period,
        'jamNumber': jam.jam_number,
        # As in our own jams: 1 or 2 for the team with lead, 0 for no lead, null when unknown
        'lead': leads[0] if leads else 0 if scores else None,
        **{f'team{team}': _serialize_team(jam, team) for team in TEAMS},
    }


def _serialize_team(jam, team):
    scores = [score for score in jam.scores.all() if score.skater.team == team]
    lineups = [lineup for lineup in jam.lineups.all() if lineup.skater.team == team]

    penalties = {}
    for penalty in jam.penalties.all():
        if penalty.skater.team == team:
            penalties.setdefault(penalty.skater, []).append(penalty.code)

    def serialize_skater(skater):
        return {
            'derbyNumber': skater.derby_number,
            'derbyName': skater.derby_name,
            # Each skater is listed once, so what is left are penalties of skaters not in the line-up
            'penalties': penalties.pop(skater, []),
        }

    # The score sheet says who jammed; the line-up is second best.
    jammer = next((score.skater for score in scores if not score.is_star_pass), None) or next(
        (lineup.skater for lineup in lineups if lineup.position == JAMMER), None)
    blockers = sorted(
        (lineup for lineup in lineups if lineup.position != JAMMER and lineup.skater != jammer),
        key=lambda lineup: lineup.position != PIVOT)

    return {
        'score': sum(score.points for score in scores),
        'isStarPass': any(score.is_star_pass for score in scores),
        'jammer': serialize_skater(jammer) if jammer else None,
        'blockers': [
            {**serialize_skater(lineup.skater), 'isPivot': lineup.position == PIVOT} for lineup in blockers],
        'otherPenalties': [serialize_skater(skater) for skater in list(penalties)],
    }
