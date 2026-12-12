"""
Stats models for roller derby statistics tracking.

Includes: League, Team, Skater, TeamColor, Game, Jam, TeamLine
"""
from django.core.validators import RegexValidator
from django.db import models
from apps.users.models import Tenant


class League(models.Model):
    """A roller derby league in a tenant's stats catalogue (its own league and its opponents).

    Leagues, and the teams, skaters and lines under them, are only visible inside
    the owning tenant.
    """
    display_name = models.CharField(max_length=100)
    owner = models.ForeignKey(
        Tenant,
        on_delete=models.PROTECT,
        related_name='owned_leagues',
        db_column='ownerTenantId',
    )
    # Marks the owner's own league (shown with an icon); null for opponents.
    tenant = models.ForeignKey(
        Tenant,
        on_delete=models.SET_NULL,
        related_name='leagues',
        db_column='tenantId',
        null=True,
        blank=True,
    )

    class Meta:
        db_table = 'league'
        ordering = ['display_name']

    def __str__(self):
        return self.display_name


class Team(models.Model):
    """A team within a league."""
    league = models.ForeignKey(
        League,
        on_delete=models.CASCADE,
        related_name='teams',
        db_column='leagueId'
    )
    display_name = models.CharField(max_length=100)
    # What officials may call the team instead of its color: a list of {name, pronunciation}.
    name_cues = models.JSONField(null=True, blank=True, db_column='nameCues')

    class Meta:
        db_table = 'team'
        ordering = ['display_name']

    def __str__(self):
        return self.display_name


class Skater(models.Model):
    """A skater on a team."""
    team = models.ForeignKey(
        Team,
        on_delete=models.CASCADE,
        related_name='skaters',
        db_column='teamId'
    )
    derby_name = models.CharField(max_length=100, db_column='derbyName')
    derby_number = models.CharField(max_length=20, db_column='derbyNumber')
    is_active = models.BooleanField(default=True, db_column='isActive')
    is_jammer = models.BooleanField(default=False, db_column='isJammer')
    is_captain = models.BooleanField(default=False, db_column='isCaptain')
    is_pivot = models.BooleanField(default=False, db_column='isPivot')

    class Meta:
        db_table = 'skater'
        ordering = ['derby_name']

    def __str__(self):
        return f"{self.derby_name} ({self.derby_number})"


class TeamColor(models.Model):
    """A color to choose from for teams. All tenants share one list.

    Games keep a copy of the colors chosen for them, so changing or deleting a color here
    leaves existing games as they are.
    """
    code = models.CharField(max_length=50, unique=True)
    name = models.CharField(max_length=50, unique=True)
    hex = models.CharField(max_length=7, validators=[RegexValidator(r'^#[0-9a-fA-F]{6}\Z')])

    class Meta:
        db_table = 'teamColor'
        ordering = ['id']

    def __str__(self):
        return self.name


class Game(models.Model):
    """A roller derby game/bout."""
    start_date = models.DateTimeField(db_column='startDate')
    location = models.CharField(max_length=200, blank=True, default='')
    team_1 = models.ForeignKey(
        Team,
        on_delete=models.CASCADE,
        related_name='home_games',
        db_column='teamId1',
        null=True,
        blank=True
    )
    # The code of the color that was chosen, and a copy of what it looked like (see TeamColor).
    team_color_1 = models.CharField(max_length=50, blank=True, default='', db_column='teamColor1')
    team_color_name_1 = models.CharField(
        max_length=50, blank=True, default='', db_default='', db_column='teamColorName1')
    team_color_hex_1 = models.CharField(
        max_length=7, blank=True, default='', db_default='', db_column='teamColorHex1')
    # What officials call the team in this game. Without a name cue they use the color.
    name_cue_1 = models.CharField(max_length=50, blank=True, default='', db_default='', db_column='nameCue1')
    team_2 = models.ForeignKey(
        Team,
        on_delete=models.CASCADE,
        related_name='away_games',
        db_column='teamId2',
        null=True,
        blank=True
    )
    team_color_2 = models.CharField(max_length=50, blank=True, default='', db_column='teamColor2')
    team_color_name_2 = models.CharField(
        max_length=50, blank=True, default='', db_default='', db_column='teamColorName2')
    team_color_hex_2 = models.CharField(
        max_length=7, blank=True, default='', db_default='', db_column='teamColorHex2')
    name_cue_2 = models.CharField(max_length=50, blank=True, default='', db_default='', db_column='nameCue2')
    is_live = models.BooleanField(default=False, db_column='isLive')
    is_finished = models.BooleanField(default=False, db_column='isFinished')
    live_stream_url = models.CharField(max_length=500, blank=True, default='', db_column='liveStreamUrl')
    score_1 = models.IntegerField(default=0, db_column='score1')
    score_2 = models.IntegerField(default=0, db_column='score2')
    tenants = models.ManyToManyField(
        Tenant,
        through='GameTenant',
        related_name='games',
        blank=True,
    )

    class Meta:
        db_table = 'game'
        ordering = ['-start_date']

    def __str__(self):
        return f"Game {self.id} - {self.start_date}"


class GameTenant(models.Model):
    """Mapping of games to tenants with access."""

    game = models.ForeignKey(
        Game,
        on_delete=models.CASCADE,
        related_name='game_tenants',
        db_column='gameId',
    )
    tenant = models.ForeignKey(
        Tenant,
        on_delete=models.CASCADE,
        related_name='game_tenants',
        db_column='tenantId',
    )

    class Meta:
        db_table = 'gameTenant'
        unique_together = ['game', 'tenant']
        ordering = ['game_id', 'tenant_id']

    def __str__(self):
        return f"{self.game_id} -> {self.tenant_id}"


class TeamLine(models.Model):
    """A predefined lineup configuration for a team."""
    team = models.ForeignKey(
        Team,
        on_delete=models.CASCADE,
        related_name='team_lines',
        db_column='teamId'
    )
    display_name = models.CharField(max_length=100, db_column='displayName')
    is_active = models.BooleanField(default=True, db_column='isActive')

    class Meta:
        db_table = 'teamline'
        ordering = ['display_name']

    def __str__(self):
        return f"{self.display_name} ({self.team.display_name})"


class Jam(models.Model):
    """A single jam within a game."""
    game = models.ForeignKey(
        Game,
        on_delete=models.CASCADE,
        related_name='jams',
        db_column='gameId'
    )
    jam_number = models.IntegerField(db_column='jamNumber')
    period = models.IntegerField()
    lead = models.IntegerField(null=True, blank=True)  # Which team has lead jammer (1 or 2)

    # Team 1 lineup
    team_1_line = models.ForeignKey(
        TeamLine,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='team1_jams',
        db_column='team1LineId'
    )
    team_1_jammer = models.ForeignKey(
        Skater,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='jammer_jams_team1',
        db_column='team1JammerId'
    )
    team_1_pivot = models.ForeignKey(
        Skater,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='pivot_jams_team1',
        db_column='team1PivotId'
    )
    team_1_blocker_1 = models.ForeignKey(
        Skater,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='blocker1_jams_team1',
        db_column='team1Blocker1Id'
    )
    team_1_blocker_2 = models.ForeignKey(
        Skater,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='blocker2_jams_team1',
        db_column='team1Blocker2Id'
    )
    team_1_blocker_3 = models.ForeignKey(
        Skater,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='blocker3_jams_team1',
        db_column='team1Blocker3Id'
    )
    team_1_score = models.IntegerField(default=0, db_column='team1Score')
    team_1_star_pass = models.BooleanField(default=False, db_column='team1StarPass')

    # Team 2 lineup
    team_2_line = models.ForeignKey(
        TeamLine,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='team2_jams',
        db_column='team2LineId'
    )
    team_2_jammer = models.ForeignKey(
        Skater,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='jammer_jams_team2',
        db_column='team2JammerId'
    )
    team_2_pivot = models.ForeignKey(
        Skater,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='pivot_jams_team2',
        db_column='team2PivotId'
    )
    team_2_blocker_1 = models.ForeignKey(
        Skater,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='blocker1_jams_team2',
        db_column='team2Blocker1Id'
    )
    team_2_blocker_2 = models.ForeignKey(
        Skater,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='blocker2_jams_team2',
        db_column='team2Blocker2Id'
    )
    team_2_blocker_3 = models.ForeignKey(
        Skater,
        on_delete=models.SET_NULL,
        null=True,
        blank=True,
        related_name='blocker3_jams_team2',
        db_column='team2Blocker3Id'
    )
    team_2_score = models.IntegerField(default=0, db_column='team2Score')
    team_2_star_pass = models.BooleanField(default=False, db_column='team2StarPass')

    # Metadata
    extra_data = models.JSONField(null=True, blank=True, db_column='extraData')
    created_on = models.DateTimeField(auto_now_add=True, db_column='createdOn')
    updated_on = models.DateTimeField(auto_now=True, db_column='updatedOn')

    class Meta:
        db_table = 'jam'
        ordering = ['game', 'period', 'jam_number']
        unique_together = ['game', 'period', 'jam_number']

    def __str__(self):
        return f"Period {self.period} Jam {self.jam_number}"
