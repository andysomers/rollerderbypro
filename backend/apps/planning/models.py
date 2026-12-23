"""
Planning models: events, planned games, charters and per-game rosters.

Planning is separate from live tracking (the stats app). Links to stats records are nullable with
SET_NULL, and the names and numbers are copied next to them, so editing or deleting a league, team or
skater never rewrites or breaks a plan (and planning never touches tracked games).
"""
import zoneinfo

from django.db import models

from apps.stats.models import Team, Skater
from apps.users.models import Tenant

MAX_CHARTER_SKATERS = 20


class Event(models.Model):
    """A day or weekend of games organised by a tenant."""
    tenant = models.ForeignKey(Tenant, on_delete=models.PROTECT, related_name='planning_events', db_column='tenantId')
    name = models.CharField(max_length=150)
    start_date = models.DateField(db_column='startDate')
    end_date = models.DateField(db_column='endDate')
    venue = models.CharField(max_length=200, blank=True, default='')
    notes = models.TextField(blank=True, default='')
    # Personal data (official emails, parsed CVs) is removed this many weeks after the event ends.
    contact_retention_weeks = models.PositiveSmallIntegerField(default=2, db_column='contactRetentionWeeks')
    # IANA name (set by the first IGRF import or by hand); the days of games are counted in this zone, UTC while blank.
    time_zone = models.CharField(max_length=64, blank=True, default='', db_column='timeZone')

    class Meta:
        db_table = 'planningEvent'
        ordering = ['-start_date', 'name']

    def __str__(self):
        return self.name

    def local_day(self, moment):
        """The calendar day of a moment in the time zone of the event."""
        try:
            zone = zoneinfo.ZoneInfo(self.time_zone or 'UTC')
        except (zoneinfo.ZoneInfoNotFoundError, ValueError):
            zone = zoneinfo.ZoneInfo('UTC')
        return moment.astimezone(zone).date()


class Charter(models.Model):
    """The skaters (up to 20) a team brings to an event; games roster a subset of them."""
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='charters', db_column='eventId')
    team_name = models.CharField(max_length=100, db_column='teamName')
    league_name = models.CharField(max_length=100, blank=True, default='', db_column='leagueName')
    team = models.ForeignKey(Team, on_delete=models.SET_NULL, null=True, blank=True, related_name='+', db_column='teamId')

    class Meta:
        db_table = 'planningCharter'
        ordering = ['team_name']
        unique_together = ['event', 'team_name']

    def __str__(self):
        return f'{self.team_name} ({self.event_id})'


class CharterSkater(models.Model):
    """A skater on a charter, with name and number copied so later edits don't rewrite the plan."""
    charter = models.ForeignKey(Charter, on_delete=models.CASCADE, related_name='skaters', db_column='charterId')
    derby_name = models.CharField(max_length=100, db_column='derbyName')
    # Text: numbers like 030 or 7777 occur.
    derby_number = models.CharField(max_length=20, blank=True, default='', db_column='derbyNumber')
    pronouns = models.CharField(max_length=50, blank=True, default='')
    is_captain = models.BooleanField(default=False, db_column='isCaptain')
    skater = models.ForeignKey(Skater, on_delete=models.SET_NULL, null=True, blank=True, related_name='+', db_column='skaterId')

    class Meta:
        db_table = 'planningCharterSkater'
        ordering = ['id']

    def __str__(self):
        return f'{self.derby_name} ({self.derby_number})'


class PlannedGame(models.Model):
    """A game in an event: when, where and who plays."""
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='games', db_column='eventId')
    sequence = models.PositiveSmallIntegerField(default=1)
    start_time = models.DateTimeField(db_column='startTime')
    venue = models.CharField(max_length=200, blank=True, default='')
    home_charter = models.ForeignKey(
        Charter, on_delete=models.SET_NULL, null=True, blank=True, related_name='+', db_column='homeCharterId')
    away_charter = models.ForeignKey(
        Charter, on_delete=models.SET_NULL, null=True, blank=True, related_name='+', db_column='awayCharterId')
    home_team_name = models.CharField(max_length=100, blank=True, default='', db_column='homeTeamName')
    away_team_name = models.CharField(max_length=100, blank=True, default='', db_column='awayTeamName')
    home_team = models.ForeignKey(Team, on_delete=models.SET_NULL, null=True, blank=True, related_name='+', db_column='homeTeamId')
    away_team = models.ForeignKey(Team, on_delete=models.SET_NULL, null=True, blank=True, related_name='+', db_column='awayTeamId')

    class Meta:
        db_table = 'planningGame'
        ordering = ['event_id', 'start_time', 'sequence']

    def __str__(self):
        return f'{self.home_team_name} - {self.away_team_name}'


class RosterEntry(models.Model):
    """A charter skater who plays in one game (a skater can be on the charter but out for this game)."""
    HOME = 'home'
    AWAY = 'away'
    SIDES = [(HOME, HOME), (AWAY, AWAY)]

    game = models.ForeignKey(PlannedGame, on_delete=models.CASCADE, related_name='roster', db_column='gameId')
    side = models.CharField(max_length=4, choices=SIDES)
    charter_skater = models.ForeignKey(CharterSkater, on_delete=models.CASCADE, related_name='roster_entries', db_column='charterSkaterId')

    class Meta:
        db_table = 'planningRosterEntry'
        ordering = ['game_id', 'side', 'charter_skater_id']
        unique_together = ['game', 'charter_skater']


class Official(models.Model):
    """A referee or non-skating official of one event (no legal name or phone number is stored).

    There is no pool: someone who applies to several events has a separate record in each of them.
    """
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='officials', db_column='eventId')
    derby_name = models.CharField(max_length=100, db_column='derbyName')
    pronouns = models.CharField(max_length=50, blank=True, default='')
    league_name = models.CharField(max_length=100, blank=True, default='', db_column='leagueName')
    # Only the link is kept for good; the parsed CV is removed after the event (see the purge command).
    cv_url = models.CharField(max_length=500, blank=True, default='', db_column='cvUrl')
    notes = models.TextField(blank=True, default='')
    # The derby name as the sheet writes it, so a renamed official is still recognised by the next import.
    sheet_name = models.CharField(max_length=100, blank=True, default='', db_column='sheetName')
    # Fields edited by hand: a sheet import never overwrites these.
    manual_fields = models.JSONField(default=list, blank=True, db_column='manualFields')
    # {position code: true/false}: experience set by hand (true = has experience, false = has none). It wins over what the CV text suggests.
    experience = models.JSONField(default=dict, blank=True)

    class Meta:
        db_table = 'planningOfficial'
        ordering = ['derby_name']
        unique_together = ['event', 'derby_name']

    def __str__(self):
        return self.derby_name


class OfficialApplication(models.Model):
    """An official's application for an event, with the positions they would like."""
    ACTIVE = 'active'
    WITHDRAWN = 'withdrawn'
    NOT_CONSIDERED = 'not-considered'
    STATUSES = [(ACTIVE, 'Active'), (WITHDRAWN, 'Withdrawn by the applicant'), (NOT_CONSIDERED, 'Not considered by the crew organisers')]

    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='applications', db_column='eventId')
    official = models.ForeignKey(Official, on_delete=models.CASCADE, related_name='applications', db_column='officialId')
    applies_so = models.BooleanField(default=False, db_column='appliesSo')
    applies_nso = models.BooleanField(default=False, db_column='appliesNso')
    positions = models.JSONField(default=list, blank=True)
    # {position code: 1 or 2}: 1 = "I apply", 2 = "I apply, but prefer another position". Empty for applications made before the
    # choice levels existed (and for hand-made ones): those positions just count as applied.
    position_levels = models.JSONField(default=dict, blank=True, db_column='positionLevels')
    remarks = models.TextField(blank=True, default='')
    # A withdrawn or excluded application stays in the list but cannot be used for the crew, and an import never reactivates it.
    status = models.CharField(max_length=20, choices=STATUSES, default=ACTIVE)
    status_note = models.CharField(max_length=200, blank=True, default='', db_column='statusNote')
    # Temporary: removed a number of weeks after the event (Event.contact_retention_weeks).
    email = models.CharField(max_length=254, blank=True, default='')
    # The CV as text when the sheet holds text and not a link (read for position keywords, see experience.py). Temporary like the email.
    cv_text = models.TextField(blank=True, default='', db_column='cvText')

    class Meta:
        db_table = 'planningApplication'
        ordering = ['official__derby_name']
        unique_together = ['event', 'official']


class CrewAssignment(models.Model):
    """An official in one position of a game's crew. An official may hold several positions of one kind (SO or NSO)."""
    game = models.ForeignKey(PlannedGame, on_delete=models.CASCADE, related_name='crew', db_column='gameId')
    position = models.CharField(max_length=10)
    official = models.ForeignKey(Official, on_delete=models.SET_NULL, null=True, blank=True, related_name='+', db_column='officialId')
    official_name = models.CharField(max_length=100, blank=True, default='', db_column='officialName')
    pronouns = models.CharField(max_length=50, blank=True, default='')
    # The numbered place within the position (OPR 1 to 3, ...). The database refuses a place that is filled twice.
    slot = models.PositiveSmallIntegerField(default=1)
    # Crew heads edit at the same time: every change bumps the version, and an edit made on an older version is refused.
    version = models.PositiveIntegerField(default=1)
    updated_by_name = models.CharField(max_length=150, blank=True, default='', db_column='updatedByName')
    updated_at = models.DateTimeField(auto_now=True, db_column='updatedAt')

    class Meta:
        db_table = 'planningCrew'
        ordering = ['game_id', 'id']
        unique_together = ['game', 'official', 'position']
        constraints = [models.UniqueConstraint(fields=['game', 'position', 'slot'], name='planning_crew_one_person_per_slot')]


class CrewChange(models.Model):
    """A line in the "who changed what" feed of a game's crew (it survives deleted entries).

    `before` / `after` hold the place as it was and became ({officialId, officialName, pronouns, position, slot}, None for an
    empty place), which is what a revert needs. `entry_id` and `version_after` identify the cell, so a revert can refuse when
    the cell changed since. Lines from before this existed have neither and cannot be reverted.
    """
    ADD, CHANGE, REMOVE = 'add', 'change', 'remove'
    CREW = 'crew'  # about event crews, their members or event roles: shown in the feed, not revertible
    # A line of a game's crew has a game; a line about event crews or roles has none (`action` is then 'crew'). `event` is set on every
    # new line (older lines reach their event through the game).
    game = models.ForeignKey(PlannedGame, on_delete=models.CASCADE, null=True, blank=True, related_name='crew_changes', db_column='gameId')
    event = models.ForeignKey(Event, on_delete=models.CASCADE, null=True, blank=True, related_name='changes', db_column='eventId')
    by_name = models.CharField(max_length=150, db_column='byName')
    text = models.CharField(max_length=300)
    at = models.DateTimeField(auto_now_add=True)
    action = models.CharField(max_length=10, blank=True, default='')
    before = models.JSONField(null=True, blank=True)
    after = models.JSONField(null=True, blank=True)
    entry_id = models.PositiveIntegerField(null=True, blank=True, db_column='entryId')
    version_after = models.PositiveIntegerField(null=True, blank=True, db_column='versionAfter')
    # Set on a change that undoes another one.
    reverts = models.ForeignKey('self', on_delete=models.SET_NULL, null=True, blank=True, related_name='reverted_by', db_column='revertsId')

    class Meta:
        db_table = 'planningCrewChange'
        ordering = ['id']


class EventCrew(models.Model):
    """A named group of officials who work the event's games together. Any number per event; officials may sit in several crews."""
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='crews', db_column='eventId')
    name = models.CharField(max_length=100)
    sort_order = models.PositiveSmallIntegerField(default=0, db_column='sortOrder')

    class Meta:
        db_table = 'planningEventCrew'
        ordering = ['sort_order', 'id']

    def __str__(self):
        return self.name


class EventCrewMember(models.Model):
    """An official in an event crew for one game position. Four OPRs in a crew rotate over the three OPR places of its games.

    The crew heads are the members at HR and HNSO (see `HEAD_POSITIONS`), nobody else. `pin_slot` pins the person to that numbered place of the position in
    every game of the crew (a head's preferred person); a game can override the pin.
    """
    crew = models.ForeignKey(EventCrew, on_delete=models.CASCADE, related_name='members', db_column='crewId')
    official = models.ForeignKey(Official, on_delete=models.SET_NULL, null=True, blank=True, related_name='+', db_column='officialId')
    official_name = models.CharField(max_length=100, blank=True, default='', db_column='officialName')
    pronouns = models.CharField(max_length=50, blank=True, default='')
    position = models.CharField(max_length=10)
    pin_slot = models.PositiveSmallIntegerField(null=True, blank=True, db_column='pinSlot')

    class Meta:
        db_table = 'planningEventCrewMember'
        ordering = ['crew_id', 'id']
        unique_together = ['crew', 'official', 'position']
        constraints = [models.UniqueConstraint(
            fields=['crew', 'position', 'pin_slot'], condition=models.Q(pin_slot__isnull=False), name='planning_member_one_pin_per_place')]


class GameCrew(models.Model):
    """Which event crew works a game (optional; a game without one is filled by hand) and the game's own pins.

    `pins` is a list of {position, slot, officialId}: for that place of this game the official is used instead of the crew's pin
    (officialId null: the place is not pinned in this game).
    """
    game = models.OneToOneField(PlannedGame, on_delete=models.CASCADE, related_name='game_crew', db_column='gameId')
    crew = models.ForeignKey(EventCrew, on_delete=models.SET_NULL, null=True, blank=True, related_name='game_links', db_column='crewId')
    pins = models.JSONField(default=list, blank=True)

    class Meta:
        db_table = 'planningGameCrew'


class EventRole(models.Model):
    """An official with a role for the whole event (THREF, THNSO, STATS)."""
    event = models.ForeignKey(Event, on_delete=models.CASCADE, related_name='roles', db_column='eventId')
    role = models.CharField(max_length=10)
    slot = models.PositiveSmallIntegerField(default=1)
    official = models.ForeignKey(Official, on_delete=models.SET_NULL, null=True, blank=True, related_name='+', db_column='officialId')
    official_name = models.CharField(max_length=100, blank=True, default='', db_column='officialName')
    pronouns = models.CharField(max_length=50, blank=True, default='')

    class Meta:
        db_table = 'planningEventRole'
        ordering = ['event_id', 'role', 'slot']
        constraints = [models.UniqueConstraint(fields=['event', 'role', 'slot'], name='planning_role_one_person_per_slot')]
