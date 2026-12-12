"""
Serializers for stats models.

Uses camelCase field names to match Angular UI expectations.
"""
from django.db.models import Sum
from rest_framework import serializers

from apps.users.models import Tenant

from .models import League, Team, Skater, TeamColor, Game, TeamLine, Jam, StatsBook, StatsBookPenalty, StatsBookScore


class LeagueSerializer(serializers.ModelSerializer):
    """Serializer for League model."""
    displayName = serializers.CharField(source='display_name')
    tenantId = serializers.PrimaryKeyRelatedField(
        source='tenant',
        queryset=Tenant.objects.all(),
        allow_null=True,
        required=False,
    )

    class Meta:
        model = League
        fields = ['id', 'displayName', 'tenantId']


class TeamSerializer(serializers.ModelSerializer):
    """Serializer for Team model."""
    displayName = serializers.CharField(source='display_name')
    leagueId = serializers.PrimaryKeyRelatedField(
        source='league',
        queryset=League.objects.all()
    )

    class Meta:
        model = Team
        fields = ['id', 'displayName', 'leagueId']


class SkaterSerializer(serializers.ModelSerializer):
    """Serializer for Skater model."""
    teamId = serializers.PrimaryKeyRelatedField(
        source='team',
        queryset=Team.objects.all()
    )
    derbyName = serializers.CharField(source='derby_name')
    derbyNumber = serializers.CharField(source='derby_number')
    isActive = serializers.BooleanField(source='is_active')
    isJammer = serializers.BooleanField(source='is_jammer')
    isCaptain = serializers.BooleanField(source='is_captain')
    isPivot = serializers.BooleanField(source='is_pivot')

    class Meta:
        model = Skater
        fields = [
            'id', 'teamId', 'derbyName', 'derbyNumber',
            'isActive', 'isJammer', 'isCaptain', 'isPivot'
        ]


class TeamColorSerializer(serializers.ModelSerializer):
    """Serializer for TeamColor model."""

    class Meta:
        model = TeamColor
        fields = ['id', 'code', 'name', 'hex']
        read_only_fields = ['code']


class GameSerializer(serializers.ModelSerializer):
    """Serializer for Game model."""
    startDate = serializers.DateTimeField(source='start_date')
    teamId1 = serializers.PrimaryKeyRelatedField(
        source='team_1',
        queryset=Team.objects.all(),
        allow_null=True,
        required=False
    )
    teamColor1 = serializers.CharField(source='team_color_1', allow_blank=True, required=False)
    teamColorName1 = serializers.CharField(
        source='team_color_name_1', allow_blank=True, required=False, max_length=50)
    teamColorHex1 = serializers.RegexField(
        r'^#[0-9a-fA-F]{6}\Z', source='team_color_hex_1', allow_blank=True, required=False)
    teamId2 = serializers.PrimaryKeyRelatedField(
        source='team_2',
        queryset=Team.objects.all(),
        allow_null=True,
        required=False
    )
    teamColor2 = serializers.CharField(source='team_color_2', allow_blank=True, required=False)
    teamColorName2 = serializers.CharField(
        source='team_color_name_2', allow_blank=True, required=False, max_length=50)
    teamColorHex2 = serializers.RegexField(
        r'^#[0-9a-fA-F]{6}\Z', source='team_color_hex_2', allow_blank=True, required=False)
    isLive = serializers.BooleanField(source='is_live')
    isFinished = serializers.BooleanField(source='is_finished')
    liveStreamUrl = serializers.CharField(source='live_stream_url', allow_blank=True, required=False)
    score1 = serializers.IntegerField(source='score_1', read_only=True)
    score2 = serializers.IntegerField(source='score_2', read_only=True)
    tenantIds = serializers.PrimaryKeyRelatedField(
        source='tenants',
        queryset=Tenant.objects.all(),
        many=True,
        required=False,
    )

    class Meta:
        model = Game
        fields = [
            'id', 'startDate', 'location',
            'teamId1', 'teamColor1', 'teamColorName1', 'teamColorHex1',
            'teamId2', 'teamColor2', 'teamColorName2', 'teamColorHex2',
            'isLive', 'isFinished', 'liveStreamUrl',
            'score1', 'score2', 'tenantIds'
        ]

    def validate_tenantIds(self, value):
        if value == []:
            raise serializers.ValidationError('At least one tenant must be provided')
        return value


class TeamLineSerializer(serializers.ModelSerializer):
    """Serializer for TeamLine model."""
    teamId = serializers.PrimaryKeyRelatedField(
        source='team',
        queryset=Team.objects.all()
    )
    displayName = serializers.CharField(source='display_name')
    isActive = serializers.BooleanField(source='is_active')

    class Meta:
        model = TeamLine
        fields = ['id', 'teamId', 'displayName', 'isActive']


class JamSerializer(serializers.ModelSerializer):
    """Serializer for Jam model."""
    gameId = serializers.PrimaryKeyRelatedField(
        source='game',
        queryset=Game.objects.all()
    )
    jamNumber = serializers.IntegerField(source='jam_number')

    # Team 1 fields
    team1LineId = serializers.PrimaryKeyRelatedField(
        source='team_1_line',
        queryset=TeamLine.objects.all(),
        allow_null=True,
        required=False
    )
    team1JammerId = serializers.PrimaryKeyRelatedField(
        source='team_1_jammer',
        queryset=Skater.objects.all(),
        allow_null=True,
        required=False
    )
    team1PivotId = serializers.PrimaryKeyRelatedField(
        source='team_1_pivot',
        queryset=Skater.objects.all(),
        allow_null=True,
        required=False
    )
    team1Blocker1Id = serializers.PrimaryKeyRelatedField(
        source='team_1_blocker_1',
        queryset=Skater.objects.all(),
        allow_null=True,
        required=False
    )
    team1Blocker2Id = serializers.PrimaryKeyRelatedField(
        source='team_1_blocker_2',
        queryset=Skater.objects.all(),
        allow_null=True,
        required=False
    )
    team1Blocker3Id = serializers.PrimaryKeyRelatedField(
        source='team_1_blocker_3',
        queryset=Skater.objects.all(),
        allow_null=True,
        required=False
    )
    team1Score = serializers.IntegerField(source='team_1_score', required=False)
    team1StarPass = serializers.BooleanField(source='team_1_star_pass', required=False)

    # Team 2 fields
    team2LineId = serializers.PrimaryKeyRelatedField(
        source='team_2_line',
        queryset=TeamLine.objects.all(),
        allow_null=True,
        required=False
    )
    team2JammerId = serializers.PrimaryKeyRelatedField(
        source='team_2_jammer',
        queryset=Skater.objects.all(),
        allow_null=True,
        required=False
    )
    team2PivotId = serializers.PrimaryKeyRelatedField(
        source='team_2_pivot',
        queryset=Skater.objects.all(),
        allow_null=True,
        required=False
    )
    team2Blocker1Id = serializers.PrimaryKeyRelatedField(
        source='team_2_blocker_1',
        queryset=Skater.objects.all(),
        allow_null=True,
        required=False
    )
    team2Blocker2Id = serializers.PrimaryKeyRelatedField(
        source='team_2_blocker_2',
        queryset=Skater.objects.all(),
        allow_null=True,
        required=False
    )
    team2Blocker3Id = serializers.PrimaryKeyRelatedField(
        source='team_2_blocker_3',
        queryset=Skater.objects.all(),
        allow_null=True,
        required=False
    )
    team2Score = serializers.IntegerField(source='team_2_score', required=False)
    team2StarPass = serializers.BooleanField(source='team_2_star_pass', required=False)

    # Metadata
    extraData = serializers.JSONField(source='extra_data', allow_null=True, required=False)
    createdOn = serializers.DateTimeField(source='created_on', read_only=True)
    updatedOn = serializers.DateTimeField(source='updated_on', read_only=True)

    def validate(self, attrs):
        """Line-ups may only use lines and skaters of the game's own teams."""
        attrs = super().validate(attrs)
        game = attrs.get('game') or getattr(self.instance, 'game', None)
        if game is None:
            return attrs
        errors = {}
        for side, team_id in ((1, game.team_1_id), (2, game.team_2_id)):
            for field in ('line', 'jammer', 'pivot', 'blocker_1', 'blocker_2', 'blocker_3'):
                value = attrs.get(f'team_{side}_{field}')
                if value is not None and value.team_id != team_id:
                    errors[f'team{side}{_camel(field)}Id'] = f'Must belong to team {side} of this game'
        if errors:
            raise serializers.ValidationError(errors)
        return attrs

    class Meta:
        model = Jam
        fields = [
            'id', 'gameId', 'jamNumber', 'period', 'lead',
            'team1LineId', 'team1JammerId', 'team1PivotId',
            'team1Blocker1Id', 'team1Blocker2Id', 'team1Blocker3Id',
            'team1Score', 'team1StarPass',
            'team2LineId', 'team2JammerId', 'team2PivotId',
            'team2Blocker1Id', 'team2Blocker2Id', 'team2Blocker3Id',
            'team2Score', 'team2StarPass',
            'extraData', 'createdOn', 'updatedOn'
        ]


def _camel(field):
    return ''.join(part.capitalize() for part in field.split('_'))


class StatsBookSerializer(serializers.ModelSerializer):
    """Summary of an uploaded StatsBook."""
    gameId = serializers.IntegerField(source='game_id', read_only=True)
    fileName = serializers.CharField(source='file_name', read_only=True)
    uploadedOn = serializers.DateTimeField(source='uploaded_on', read_only=True)
    jamCount = serializers.IntegerField(source='jams.count', read_only=True)
    score1 = serializers.SerializerMethodField()
    score2 = serializers.SerializerMethodField()
    penalties1 = serializers.SerializerMethodField()
    penalties2 = serializers.SerializerMethodField()

    class Meta:
        model = StatsBook
        fields = [
            'id', 'gameId', 'fileName', 'uploadedOn', 'jamCount',
            'score1', 'score2', 'penalties1', 'penalties2', 'warnings'
        ]

    def get_score1(self, statsbook):
        return self._score(statsbook, 1)

    def get_score2(self, statsbook):
        return self._score(statsbook, 2)

    def get_penalties1(self, statsbook):
        return self._penalties(statsbook, 1)

    def get_penalties2(self, statsbook):
        return self._penalties(statsbook, 2)

    def _score(self, statsbook, team):
        scores = StatsBookScore.objects.filter(skater__statsbook=statsbook, skater__team=team)
        return scores.aggregate(total=Sum('points'))['total'] or 0

    def _penalties(self, statsbook, team):
        return StatsBookPenalty.objects.filter(skater__statsbook=statsbook, skater__team=team).count()
