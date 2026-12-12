"""
Stores a parsed StatsBook with a game, next to (never merged into) the recorded jams.
"""
import unicodedata
from difflib import SequenceMatcher

from django.db import transaction

from .models import (
    Skater, StatsBook, StatsBookJam, StatsBookLineup, StatsBookPenalty, StatsBookScore, StatsBookSkater
)
from .statsbook_parser import AWAY, HOME, skater_key

# Words in nearly every team name, which say nothing about which team it is.
COMMON_WORDS = {'roller', 'rollers', 'rollerderby', 'derby', 'rd', 'league', 'team', 'the'}


class SidesUnclearError(Exception):
    """Can't tell which of the game's teams is the StatsBook's home team."""


def _normalize(name):
    ascii_name = unicodedata.normalize('NFKD', name).encode('ascii', 'ignore').decode().lower()
    words = ''.join(char if char.isalnum() else ' ' for char in ascii_name).split()
    return ''.join(word for word in words if word not in COMMON_WORDS) or ''.join(words)


def _similarity(parsed_team, team):
    """From 0 (nothing alike) to 2 (same league and same team name)."""
    pairs = (
        (_normalize(parsed_team.league), _normalize(team.league.display_name)),
        (_normalize(parsed_team.name), _normalize(team.display_name)),
    )
    return sum(SequenceMatcher(None, left, right).ratio() for left, right in pairs if left and right)


def find_home_team(book, game):
    """Which team of the game (1 or 2) is the StatsBook's home team, by name."""
    home, away = book.teams[HOME], book.teams[AWAY]
    home_is_1 = (_similarity(home, game.team_1), _similarity(away, game.team_2))
    home_is_2 = (_similarity(home, game.team_2), _similarity(away, game.team_1))
    best = max(home_is_1, home_is_2, key=sum)
    if max(best) < 1 or abs(sum(home_is_1) - sum(home_is_2)) < 0.5:
        raise SidesUnclearError()
    return 1 if best is home_is_1 else 2


def _game_warnings(book, game, sides):
    """Signs that this is the StatsBook of another game."""
    warnings = []
    for side, number in sides.items():
        team = game.team_1 if number == 1 else game.team_2
        if _similarity(book.teams[side], team) < 1:
            warnings.append(f'The StatsBook has "{book.teams[side]}" where this game has '
                            f'"{team.league.display_name} / {team.display_name}"')
    # Games are stored in UTC, so the date can be off by one.
    if book.date and abs((book.date - game.start_date.date()).days) > 1:
        warnings.append(f'The StatsBook is from {book.date}, but this game is on {game.start_date.date()}')
    return warnings


@transaction.atomic
def import_statsbook(book, game, file_name, home_team=None):
    """Saves the StatsBook, replacing an earlier one of this game."""
    home_team = home_team or find_home_team(book, game)
    sides = {HOME: home_team, AWAY: 3 - home_team}

    StatsBook.objects.filter(game=game).delete()
    statsbook = StatsBook.objects.create(
        game=game, file_name=file_name[:255], warnings=_game_warnings(book, game, sides) + book.warnings)

    # One by one: MySQL doesn't return the ids of a bulk insert.
    jams = {
        (period, jam_number): StatsBookJam.objects.create(
            statsbook=statsbook, period=period, jam_number=jam_number)
        for period, jam_number in sorted(book.jams)
    }

    scores, lineups, penalties = [], [], []
    for side, number in sides.items():
        team = book.teams[side]
        skaters = _create_skaters(statsbook, team, number, game)
        scores += [
            StatsBookScore(
                jam=jams[(score.period, score.jam_number)], skater=skaters[score.number],
                is_star_pass=score.is_star_pass, is_lead=score.is_lead, is_lost=score.is_lost,
                is_called=score.is_called, is_injury=score.is_injury, is_no_initial=score.is_no_initial,
                trips=score.trips, points=sum(score.trips))
            for score in team.scores
        ]
        lineups += [
            StatsBookLineup(
                jam=jams[(lineup.period, lineup.jam_number)], skater=skaters[lineup.number],
                position=lineup.position, box=lineup.box[:20],
                box_after_star_pass=lineup.box_after_star_pass[:20])
            for lineup in team.lineups.values()
        ]
        penalties += [
            StatsBookPenalty(
                jam=jams.get((penalty.period, penalty.jam_number)), skater=skaters[penalty.number],
                period=penalty.period, code=penalty.code[:10])
            for penalty in team.penalties
        ]
    StatsBookScore.objects.bulk_create(scores)
    StatsBookLineup.objects.bulk_create(lineups)
    StatsBookPenalty.objects.bulk_create(penalties)
    return statsbook


def _create_skaters(statsbook, team, number, game):
    """The StatsBook's roster, linked to our own skaters where the skater number matches one."""
    team_id = game.team_1_id if number == 1 else game.team_2_id
    ours = {}
    for skater in Skater.objects.filter(team_id=team_id):
        ours.setdefault(skater_key(skater.derby_number), []).append(skater)
    result = {}
    for key, parsed in team.skaters.items():
        matches = ours.get(key, [])
        result[key] = StatsBookSkater.objects.create(
            statsbook=statsbook, team=number, skater=matches[0] if len(matches) == 1 else None,
            derby_name=parsed.name[:100], derby_number=parsed.number[:20], is_skating=parsed.is_skating)
    return result
