"""
Permission scopes, derived from the role flags on the user.
"""


class Scope:
    """All available permission scopes."""
    HOME_READ = 'home-read'
    COURSES_READ = 'courses-read'
    COURSES_WRITE = 'courses-write'
    COURSES_MANAGE = 'courses-manage'
    SKILLS_READ = 'skills-read'
    SKILLS_WRITE = 'skills-write'
    TESTS_READ = 'tests-read'
    TESTS_WRITE = 'tests-write'
    TESTS_MANAGE = 'tests-manage'
    LEAGUES_READ = 'leagues-read'
    LEAGUES_WRITE = 'leagues-write'
    TEAMS_READ = 'teams-read'
    TEAMS_WRITE = 'teams-write'
    SKATERS_READ = 'skaters-read'
    SKATERS_WRITE = 'skaters-write'
    GAMES_READ = 'games-read'
    GAMES_WRITE = 'games-write'
    JAMS_READ = 'jams-read'
    JAMS_WRITE = 'jams-write'
    LIVE_READ = 'live-read'
    PROFILE_READ = 'profile-read'
    PROFILE_WRITE = 'profile-write'
    USERS_READ = 'users-read'
    USERS_WRITE = 'users-write'
    TENANT_READ = 'tenant-read'
    TENANT_WRITE = 'tenant-write'
    COLORS_WRITE = 'colors-write'
    CATEGORIES_WRITE = 'categories-write'
    PLANNING_READ = 'planning-read'
    PLANNING_WRITE = 'planning-write'

    @classmethod
    def all_scopes(cls):
        """Return all available scopes."""
        return [
            cls.HOME_READ,
            cls.COURSES_READ, cls.COURSES_WRITE, cls.COURSES_MANAGE,
            cls.SKILLS_READ, cls.SKILLS_WRITE,
            cls.TESTS_READ, cls.TESTS_WRITE, cls.TESTS_MANAGE,
            cls.LEAGUES_READ, cls.LEAGUES_WRITE,
            cls.TEAMS_READ, cls.TEAMS_WRITE,
            cls.SKATERS_READ, cls.SKATERS_WRITE,
            cls.GAMES_READ, cls.GAMES_WRITE,
            cls.JAMS_READ, cls.JAMS_WRITE,
            cls.LIVE_READ,
            cls.PROFILE_READ, cls.PROFILE_WRITE,
            cls.USERS_READ, cls.USERS_WRITE,
            cls.TENANT_READ, cls.TENANT_WRITE,
            cls.COLORS_WRITE,
            cls.CATEGORIES_WRITE,
            cls.PLANNING_READ, cls.PLANNING_WRITE,
        ]


def get_scopes_for_user(user):
    """
    Calculate scopes for a user based on their roles.
    """
    if not user or not user.is_authenticated:
        return []

    scopes = set()

    # Administrators get all scopes
    if user.is_administrator:
        return Scope.all_scopes()

    # All authenticated users get basic scopes
    scopes.add(Scope.HOME_READ)
    scopes.add(Scope.PROFILE_READ)
    scopes.add(Scope.PROFILE_WRITE)
    scopes.add(Scope.TENANT_READ)

    # Skater scopes
    if user.is_skater:
        scopes.update([
            Scope.COURSES_READ,
            Scope.COURSES_WRITE,
            Scope.SKILLS_READ,
            Scope.TESTS_READ,
            Scope.TESTS_WRITE,
            Scope.LEAGUES_READ,
            Scope.TEAMS_READ,
            Scope.SKATERS_READ,
            Scope.GAMES_READ,
            Scope.JAMS_READ,
            Scope.LIVE_READ,
        ])

    # Trainer scopes (extends skater)
    if user.is_trainer:
        scopes.update([
            Scope.COURSES_READ,
            Scope.COURSES_WRITE,
            Scope.COURSES_MANAGE,
            Scope.SKILLS_READ,
            Scope.SKILLS_WRITE,
            Scope.TESTS_READ,
            Scope.TESTS_WRITE,
            Scope.TESTS_MANAGE,
            Scope.LEAGUES_READ,
            Scope.LEAGUES_WRITE,
            Scope.TEAMS_READ,
            Scope.TEAMS_WRITE,
            Scope.SKATERS_READ,
            Scope.SKATERS_WRITE,
            Scope.GAMES_READ,
            Scope.GAMES_WRITE,
            Scope.JAMS_READ,
            Scope.JAMS_WRITE,
            Scope.LIVE_READ,
            Scope.USERS_READ,
            # Planning is open to anyone who can manage a league
            Scope.PLANNING_READ,
            Scope.PLANNING_WRITE,
        ])

    # Bench coach scopes (stats)
    if user.is_bench:
        scopes.update([
            Scope.LEAGUES_READ,
            Scope.TEAMS_READ,
            Scope.SKATERS_READ,
            Scope.GAMES_READ,
            Scope.GAMES_WRITE,
            Scope.JAMS_READ,
            Scope.JAMS_WRITE,
            Scope.LIVE_READ,
        ])

    # Contact safe users have restricted course access
    # (handled at the view level, not scope level)

    return list(scopes)
