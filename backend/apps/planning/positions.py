"""Officiating positions. Skating officials (SO) and non-skating officials (NSO) are never mixed for one person in one game."""
SO = 'so'
NSO = 'nso'

POSITIONS = [
    ('HR', 'Head Referee', SO), ('IPR', 'Inside Pack Referee', SO), ('JR', 'Jammer Referee', SO),
    ('OPR', 'Outside Pack Referee', SO), ('ALT', 'Referee alternate', SO),
    ('HNSO', 'Head Non Skating Official', NSO), ('PW', 'Penalty Wrangler', NSO), ('JT', 'Jam Timer', NSO),
    ('PLT', 'Penalty Lineup Tracker', NSO), ('SBO', 'Scoreboard Operator', NSO), ('SK', 'Scorekeeper', NSO),
    ('PBM', 'Penalty Box Manager', NSO), ('PBT', 'Penalty Box Timer', NSO), ('ALTN', 'Alternate Non Skating Official', NSO),
    ('STATS', 'Stats', NSO),
]
KIND = {code: kind for code, _, kind in POSITIONS}
NAMES = {code: name for code, name, _ in POSITIONS}

# How many people fill each position in one game (the crew sheet's layout); each place is a numbered slot, so two crew heads
# working at the same time can never fill the same place twice.
SLOTS = {
    'HR': 1, 'IPR': 1, 'JR': 2, 'OPR': 3, 'ALT': 1, 'HNSO': 1, 'PW': 1, 'JT': 1, 'PLT': 2, 'SBO': 1, 'SK': 2, 'PBM': 1, 'PBT': 2,
    'ALTN': 1, 'STATS': 3,
}
