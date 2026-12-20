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
