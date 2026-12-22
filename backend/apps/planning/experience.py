"""Whether an official has experience in a position: set by hand per official and position, otherwise a guess from the CV text.

Rule-based keyword matching (no AI): the CV text of the application (only there when the sheet held text and not a link) is searched for the
position's code or name. A hand-made setting always wins. The CV text can only show experience, never its absence. Without either, the experience is unknown (None), and nothing is flagged.
"""
import re

from .positions import NAMES

# Extra spellings besides the code and the full name.
ALIASES = {
    'HR': ['head ref'], 'IPR': ['inside pack', 'pivot ref'], 'JR': ['jammer ref'], 'OPR': ['outside pack', 'opr'],
    'HNSO': ['head nso'], 'PW': ['penalty wrangl'], 'JT': ['jam timer', 'jam timing'], 'PLT': ['penalty lineup', 'penalty line-up', 'lineup tracker'],
    'SBO': ['scoreboard', 'score board'], 'SK': ['scorekeep', 'score keep', 'score-keep'], 'PBM': ['penalty box manag'],
    'PBT': ['penalty box timer', 'penalty box tim'],
}


def cv_mentions(cv_text, position):
    """True when the CV text mentions the position (by code as a word, or by name)."""
    text = cv_text.lower()
    names = [NAMES.get(position, '').lower(), *ALIASES.get(position, [])]
    if any(name and name in text for name in names):
        return True
    return re.search(rf'\b{re.escape(position)}\b', cv_text) is not None  # the code in capitals only: "hr" is also human resources


def experience_of(official, application, position):
    """True or False when set by hand, True when the CV text mentions it, otherwise None."""
    manual = (official.experience or {}).get(position) if official is not None else None
    if manual is not None:
        return manual
    cv_text = getattr(application, 'cv_text', '') if application is not None else ''
    # A CV that mentions the position is a hint of experience; one that does not says nothing (it may be short or written differently).
    return True if cv_text and cv_mentions(cv_text, position) else None


def experience_note(official, application, position):
    """(experience, note): the note is set when the official has no experience in the position, naming the applied positions they do have
    experience in."""
    experience = experience_of(official, application, position)
    if experience is not False:
        return experience, ''
    applied = application.positions if application is not None else []
    others = [code for code in applied if code != position and experience_of(official, application, code)]
    note = f'No {position} experience'
    return False, f'{note}, has {", ".join(others)} experience' if others else note


def experience_rank(official, application, position):
    """For sorting: experienced first (0), unknown (1), no experience (2)."""
    return {True: 0, None: 1, False: 2}[experience_of(official, application, position)]
