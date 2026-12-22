"""Officiating positions. Within one game a person is never both a skating (SO) and a non-skating (NSO) official; across games the kind is only a guideline."""
SO = 'so'
NSO = 'nso'

POSITIONS = [
    ('HR', 'Head Referee', SO), ('IPR', 'Inside Pack Referee', SO), ('JR', 'Jammer Referee', SO),
    ('OPR', 'Outside Pack Referee', SO), ('ALT', 'Referee alternate', SO),
    ('HNSO', 'Head Non Skating Official', NSO), ('PW', 'Penalty Wrangler', NSO), ('JT', 'Jam Timer', NSO),
    ('PLT', 'Penalty Lineup Tracker', NSO), ('SBO', 'Scoreboard Operator', NSO), ('SK', 'Scorekeeper', NSO),
    ('PBM', 'Penalty Box Manager', NSO), ('PBT', 'Penalty Box Timer', NSO), ('ALTN', 'Alternate Non Skating Official', NSO),
]
# No longer a place on a game's crew (it becomes an event role): kept so existing assignments and applications stay valid.
LEGACY_POSITIONS = [('STATS', 'Stats', NSO)]
# The heads may be combined with one other position in a game; everyone else holds one position per game.
HEAD_POSITIONS = {'HR', 'HNSO'}
KIND = {code: kind for code, _, kind in POSITIONS + LEGACY_POSITIONS}
NAMES = {code: name for code, name, _ in POSITIONS + LEGACY_POSITIONS}

# How many people fill each position in one game (the crew sheet's layout); each place is a numbered slot, so two crew heads
# working at the same time can never fill the same place twice.
SLOTS = {
    'HR': 1, 'IPR': 2, 'JR': 2, 'OPR': 3, 'ALT': 1, 'HNSO': 1, 'PW': 1, 'JT': 1, 'PLT': 2, 'SBO': 1, 'SK': 2, 'PBM': 1, 'PBT': 2,
    'ALTN': 1, 'STATS': 3,
}

# Roles for the whole event, not for one game: the tournament heads (THREF, THNSO) and the stats team. A tournament head may also be put
# in a game position (an OPR who dropped out, say); only game places count as games worked, never the head role.
EVENT_ROLES = [('THREF', 'Tournament Head Referee', 1), ('THNSO', 'Tournament Head Non Skating Official', 1), ('STATS', 'Stats', 3)]
EVENT_ROLE_NAMES = {code: name for code, name, _ in EVENT_ROLES}
EVENT_ROLE_SLOTS = {code: slots for code, _, slots in EVENT_ROLES}
