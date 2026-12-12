"""
Stats models for roller derby statistics tracking.

Includes: League, Team, Skater, TeamColor, Game, Jam, TeamLine, and the StatsBook tables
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


class StatsBook(models.Model):
    """An uploaded WFTDA StatsBook: the official statistics of a finished game.

    Kept apart from the jams we record ourselves, so the two can be compared.
    """
    game = models.OneToOneField(
        Game,
        on_delete=models.CASCADE,
        related_name='statsbook',
        db_column='gameId'
    )
    file_name = models.CharField(max_length=255, db_column='fileName')
    # Things in the file that look wrong, for the person who uploaded it
    warnings = models.JSONField(default=list)
    uploaded_on = models.DateTimeField(auto_now_add=True, db_column='uploadedOn')

    class Meta:
        db_table = 'statsbook'

    def __str__(self):
        return f"StatsBook of game {self.game_id}"


class StatsBookSkater(models.Model):
    """A skater on a StatsBook roster."""
    statsbook = models.ForeignKey(
        StatsBook,
        on_delete=models.CASCADE,
        related_name='skaters',
        db_column='statsbookId'
    )
    team = models.IntegerField()  # 1 or 2: the game's team_1 or team_2
    # The same person in our own catalogue, when the skater number matches
    skater = models.ForeignKey(
        Skater,
        on_delete=models.SET_NULL,
        related_name='statsbook_skaters',
        db_column='skaterId',
        null=True,
        blank=True
    )
    derby_name = models.CharField(max_length=100, blank=True, default='', db_column='derbyName')
    derby_number = models.CharField(max_length=20, db_column='derbyNumber')
    # False for skaters on the charter who did not skate this game
    is_skating = models.BooleanField(default=True, db_column='isSkating')

    class Meta:
        db_table = 'statsbookSkater'
        ordering = ['statsbook', 'team', 'derby_number']
        unique_together = ['statsbook', 'team', 'derby_number']

    def __str__(self):
        return f"{self.derby_name} ({self.derby_number})"


class StatsBookJam(models.Model):
    """A jam in a StatsBook. Same period and jam number as the Jam we recorded."""
    statsbook = models.ForeignKey(
        StatsBook,
        on_delete=models.CASCADE,
        related_name='jams',
        db_column='statsbookId'
    )
    period = models.IntegerField()
    jam_number = models.IntegerField(db_column='jamNumber')

    class Meta:
        db_table = 'statsbookJam'
        ordering = ['statsbook', 'period', 'jam_number']
        unique_together = ['statsbook', 'period', 'jam_number']

    def __str__(self):
        return f"Period {self.period} Jam {self.jam_number}"


class StatsBookScore(models.Model):
    """What a jammer did in a jam. After a star pass there is a second one, for the pivot."""
    jam = models.ForeignKey(
        StatsBookJam,
        on_delete=models.CASCADE,
        related_name='scores',
        db_column='jamId'
    )
    skater = models.ForeignKey(
        StatsBookSkater,
        on_delete=models.CASCADE,
        related_name='scores',
        db_column='statsbookSkaterId'
    )
    is_star_pass = models.BooleanField(default=False, db_column='isStarPass')  # Got the star from the jammer
    is_lead = models.BooleanField(default=False, db_column='isLead')
    is_lost = models.BooleanField(default=False, db_column='isLost')
    is_called = models.BooleanField(default=False, db_column='isCalled')
    is_injury = models.BooleanField(default=False, db_column='isInjury')
    is_no_initial = models.BooleanField(default=False, db_column='isNoInitial')
    points = models.IntegerField(default=0)
    trips = models.JSONField(default=list)  # Points per scoring trip

    class Meta:
        db_table = 'statsbookScore'
        ordering = ['jam', 'is_star_pass']

    def __str__(self):
        return f"{self.skater}: {self.points}"


class StatsBookLineup(models.Model):
    """A skater on the track in a jam."""
    jam = models.ForeignKey(
        StatsBookJam,
        on_delete=models.CASCADE,
        related_name='lineups',
        db_column='jamId'
    )
    skater = models.ForeignKey(
        StatsBookSkater,
        on_delete=models.CASCADE,
        related_name='lineups',
        db_column='statsbookSkaterId'
    )
    # jammer, pivot or blocker, at the start of the jam: a star pass doesn't change it
    position = models.CharField(max_length=10)
    # StatsBook codes: - entered the box, S started in it, + and $ the same but also left it, 3 injured
    box = models.CharField(max_length=20, blank=True, default='')
    box_after_star_pass = models.CharField(max_length=20, blank=True, default='', db_column='boxAfterStarPass')

    class Meta:
        db_table = 'statsbookLineup'
        ordering = ['jam', 'skater']
        unique_together = ['jam', 'skater']

    def __str__(self):
        return f"{self.skater}: {self.position}"


class StatsBookPenalty(models.Model):
    """A penalty in a StatsBook."""
    skater = models.ForeignKey(
        StatsBookSkater,
        on_delete=models.CASCADE,
        related_name='penalties',
        db_column='statsbookSkaterId'
    )
    period = models.IntegerField()
    # Null when the StatsBook doesn't have a valid jam number for it
    jam = models.ForeignKey(
        StatsBookJam,
        on_delete=models.CASCADE,
        related_name='penalties',
        db_column='jamId',
        null=True,
        blank=True
    )
    code = models.CharField(max_length=10)  # WFTDA penalty code, such as B for back block

    class Meta:
        db_table = 'statsbookPenalty'
        ordering = ['id']

    def __str__(self):
        return f"{self.skater}: {self.code}"
