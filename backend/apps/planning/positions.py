"""Officiating positions. Within one game a person is never both a skating (SO) and a non-skating (NSO) official; across games the kind is only a guideline."""
SO = 'so'
NSO = 'nso'

POSITIONS = [
    ('HR', 'Head Referee', SO), ('IPR', 'Inside Pack Referee', SO), ('JR', 'Jammer Referee', SO),
    ('OPR', 'Outside Pack Referee', SO), ('ALT', 'Referee alternate', SO),
    ('HNSO', 'Head Non Skating Official', NSO), ('PW', 'Penalty Wrangler', NSO), ('JT', 'Jam Timer', NSO),
    ('PLT', 'Penalty Lineup Tracker', NSO), ('SBO', 'Scoreboard Operator', NSO), ('SK', 'Scorekeeper', NSO),
    ('PBM', 'Penalty Box Manager', NSO), ('PBT', 'Penalty Box Timer', NSO), ('ALTNSO', 'Alternate Non Skating Official', NSO),
]
# No longer a place on a game's crew (it becomes an event role): kept so existing assignments and applications stay valid.
LEGACY_POSITIONS = [('STATS', 'Stats', NSO)]
KIND = {code: kind for code, _, kind in POSITIONS + LEGACY_POSITIONS}
NAMES = {code: name for code, name, _ in POSITIONS + LEGACY_POSITIONS}

# How many people fill each position in one game (the crew sheet's layout); each place is a numbered slot, so two crew heads
# working at the same time can never fill the same place twice.
SLOTS = {
    'HR': 1, 'IPR': 2, 'JR': 2, 'OPR': 3, 'ALT': 1, 'HNSO': 1, 'PW': 1, 'JT': 1, 'PLT': 2, 'SBO': 1, 'SK': 2, 'PBM': 1, 'PBT': 2,
    'ALTNSO': 1, 'STATS': 3,
}
