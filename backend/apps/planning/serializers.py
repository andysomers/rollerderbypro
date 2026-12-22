"""Serializers for planning models (camelCase, like the stats app)."""
from rest_framework import serializers

from apps.stats.models import Team, Skater

from .models import (
    MAX_CHARTER_SKATERS, Charter, CharterSkater, CrewAssignment, Event, Official, OfficialApplication, PlannedGame,
)
from .positions import KIND, NAMES, SLOTS
from .purge import contacts_expired


KIND_WORDS = {'so': 'skating', 'nso': 'non-skating'}


def fill_blank(attrs, field, value):
    """Copy a name from a linked record when the client sent none (or an empty one)."""
    if not attrs.get(field):
        attrs[field] = value


class EventSerializer(serializers.ModelSerializer):
    startDate = serializers.DateField(source='start_date')
    endDate = serializers.DateField(source='end_date')
    contactRetentionWeeks = serializers.IntegerField(
        source='contact_retention_weeks', min_value=0, max_value=52, required=False)

    sheetUrl = serializers.CharField(source='sheet_url', required=False, allow_blank=True, max_length=500)

    class Meta:
        model = Event
        fields = ['id', 'name', 'startDate', 'endDate', 'venue', 'notes', 'sheetUrl', 'contactRetentionWeeks']

    def validate(self, attrs):
        start = attrs.get('start_date', getattr(self.instance, 'start_date', None))
        end = attrs.get('end_date', getattr(self.instance, 'end_date', None))
        if start and end and end < start:
            raise serializers.ValidationError({'endDate': 'The end date cannot be before the start date'})
        return attrs


class CharterSkaterSerializer(serializers.ModelSerializer):
    charterId = serializers.PrimaryKeyRelatedField(source='charter', queryset=Charter.objects.all())
    derbyName = serializers.CharField(source='derby_name', required=False, allow_blank=True)
    derbyNumber = serializers.CharField(source='derby_number', required=False, allow_blank=True)
    isCaptain = serializers.BooleanField(source='is_captain', required=False)
    skaterId = serializers.PrimaryKeyRelatedField(
        source='skater', queryset=Skater.objects.all(), allow_null=True, required=False)

    class Meta:
        model = CharterSkater
        fields = ['id', 'charterId', 'derbyName', 'derbyNumber', 'pronouns', 'isCaptain', 'skaterId']

    def validate(self, attrs):
        if self.instance is not None and 'charter' in attrs and attrs['charter'].id != self.instance.charter_id:
            raise serializers.ValidationError({'charterId': 'A skater cannot be moved to another charter'})
        skater = attrs.get('skater')
        # Copy the name and number from a linked stats skater when they are not given.
        if skater is not None:
            fill_blank(attrs, 'derby_name', skater.derby_name)
            fill_blank(attrs, 'derby_number', skater.derby_number)
        if not (attrs.get('derby_name', getattr(self.instance, 'derby_name', '')) or '').strip():
            raise serializers.ValidationError({'derbyName': 'A derby name is required'})
        charter = attrs.get('charter', getattr(self.instance, 'charter', None))
        if charter is not None and self.instance is None and charter.skaters.count() >= MAX_CHARTER_SKATERS:
            raise serializers.ValidationError({'charterId': f'A charter has at most {MAX_CHARTER_SKATERS} skaters'})
        return attrs


class CharterSerializer(serializers.ModelSerializer):
    eventId = serializers.PrimaryKeyRelatedField(source='event', queryset=Event.objects.all())
    teamName = serializers.CharField(source='team_name', required=False, allow_blank=True)
    leagueName = serializers.CharField(source='league_name', required=False, allow_blank=True)
    teamId = serializers.PrimaryKeyRelatedField(source='team', queryset=Team.objects.all(), allow_null=True, required=False)
    skaters = CharterSkaterSerializer(many=True, read_only=True)

    class Meta:
        model = Charter
        fields = ['id', 'eventId', 'teamName', 'leagueName', 'teamId', 'skaters']

    def validate(self, attrs):
        if self.instance is not None and 'event' in attrs and attrs['event'].id != self.instance.event_id:
            raise serializers.ValidationError({'eventId': 'A charter cannot be moved to another event'})
        team = attrs.get('team')
        if team is not None:
            fill_blank(attrs, 'team_name', team.display_name)
            fill_blank(attrs, 'league_name', team.league.display_name)
        if not (attrs.get('team_name', getattr(self.instance, 'team_name', '')) or '').strip():
            raise serializers.ValidationError({'teamName': 'A team name is required'})
        event = attrs.get('event', getattr(self.instance, 'event', None))
        name = attrs.get('team_name', getattr(self.instance, 'team_name', ''))
        clash = Charter.objects.filter(event=event, team_name=name)
        if self.instance is not None:
            clash = clash.exclude(pk=self.instance.pk)
        if clash.exists():
            raise serializers.ValidationError({'teamName': 'This team already has a charter in the event'})
        return attrs


class PlannedGameSerializer(serializers.ModelSerializer):
    eventId = serializers.PrimaryKeyRelatedField(source='event', queryset=Event.objects.all())
    startTime = serializers.DateTimeField(source='start_time')
    homeCharterId = serializers.PrimaryKeyRelatedField(
        source='home_charter', queryset=Charter.objects.all(), allow_null=True, required=False)
    awayCharterId = serializers.PrimaryKeyRelatedField(
        source='away_charter', queryset=Charter.objects.all(), allow_null=True, required=False)
    homeTeamName = serializers.CharField(source='home_team_name', required=False, allow_blank=True)
    awayTeamName = serializers.CharField(source='away_team_name', required=False, allow_blank=True)
    homeTeamId = serializers.PrimaryKeyRelatedField(
        source='home_team', queryset=Team.objects.all(), allow_null=True, required=False)
    awayTeamId = serializers.PrimaryKeyRelatedField(
        source='away_team', queryset=Team.objects.all(), allow_null=True, required=False)

    class Meta:
        model = PlannedGame
        fields = [
            'id', 'eventId', 'sequence', 'startTime', 'venue', 'homeCharterId', 'awayCharterId',
            'homeTeamName', 'awayTeamName', 'homeTeamId', 'awayTeamId',
        ]

    def validate(self, attrs):
        if self.instance is not None and 'event' in attrs and attrs['event'].id != self.instance.event_id:
            raise serializers.ValidationError({'eventId': 'A game cannot be moved to another event'})
        event = attrs.get('event', getattr(self.instance, 'event', None))
        home = attrs.get('home_charter', getattr(self.instance, 'home_charter', None))
        away = attrs.get('away_charter', getattr(self.instance, 'away_charter', None))
        if home is not None and home == away:
            raise serializers.ValidationError({'awayCharterId': 'A game needs two different charters'})
        for side in ('home', 'away'):
            charter = attrs.get(f'{side}_charter')
            if charter is not None:
                if charter.event_id != event.id:
                    raise serializers.ValidationError({f'{side}CharterId': 'The charter belongs to another event'})
            # The name is copied when a charter or team is chosen, not again when an unchanged one is sent along.
            new_charter = charter is not None and (self.instance is None or charter != getattr(self.instance, f'{side}_charter'))
            if new_charter:
                fill_blank(attrs, f'{side}_team_name', charter.team_name)
            team = attrs.get(f'{side}_team')
            if team is not None and (self.instance is None or team != getattr(self.instance, f'{side}_team')):
                fill_blank(attrs, f'{side}_team_name', team.display_name)
        return attrs

    def update(self, instance, validated_data):
        """Changing a side's charter drops that side's roster, which belonged to the old charter."""
        changed = [side for side in ('home', 'away')
                   if f'{side}_charter' in validated_data and validated_data[f'{side}_charter'] != getattr(instance, f'{side}_charter')]
        game = super().update(instance, validated_data)
        for side in changed:
            game.roster.filter(side=side).delete()
        return game


class OfficialSerializer(serializers.ModelSerializer):
    derbyName = serializers.CharField(source='derby_name', max_length=100)
    leagueName = serializers.CharField(source='league_name', required=False, allow_blank=True)
    cvUrl = serializers.CharField(source='cv_url', required=False, allow_blank=True, max_length=500)

    class Meta:
        model = Official
        fields = ['id', 'derbyName', 'pronouns', 'leagueName', 'cvUrl', 'notes']

    def validate_derbyName(self, value):
        value = ' '.join(value.split())
        if not value:
            raise serializers.ValidationError('A derby name is required')
        tenant_id = self.context['tenant_id']
        clash = Official.objects.filter(tenant_id=tenant_id, derby_name__iexact=value)
        if self.instance is not None:
            clash = clash.exclude(pk=self.instance.pk)
        if clash.exists():
            raise serializers.ValidationError('An official with this derby name already exists')
        return value


class OfficialApplicationSerializer(serializers.ModelSerializer):
    eventId = serializers.PrimaryKeyRelatedField(source='event', queryset=Event.objects.all())
    officialId = serializers.PrimaryKeyRelatedField(source='official', queryset=Official.objects.all())
    appliesSo = serializers.BooleanField(source='applies_so', required=False)
    appliesNso = serializers.BooleanField(source='applies_nso', required=False)
    positions = serializers.ListField(child=serializers.CharField(), required=False)
    statusNote = serializers.CharField(source='status_note', required=False, allow_blank=True, max_length=200)
    crewCount = serializers.SerializerMethodField()

    class Meta:
        model = OfficialApplication
        fields = ['id', 'eventId', 'officialId', 'appliesSo', 'appliesNso', 'positions', 'remarks', 'email', 'status', 'statusNote', 'crewCount']
        validators = []  # the duplicate check is in validate()

    def get_crewCount(self, obj):
        """In how many crew places the official is planned in this event (a withdrawn applicant must not be forgotten there)."""
        return CrewAssignment.objects.filter(official_id=obj.official_id, game__event_id=obj.event_id).count()

    def validate_positions(self, value):
        unknown = [code for code in value if code not in KIND]
        if unknown:
            raise serializers.ValidationError(f'Unknown positions: {", ".join(unknown)}')
        return list(dict.fromkeys(value))

    def validate(self, attrs):
        if self.instance is not None and (
                ('event' in attrs and attrs['event'] != self.instance.event) or ('official' in attrs and attrs['official'] != self.instance.official)):
            raise serializers.ValidationError('An application cannot be moved to another event or official')
        so = attrs.get('applies_so', getattr(self.instance, 'applies_so', False))
        nso = attrs.get('applies_nso', getattr(self.instance, 'applies_nso', False))
        for code in attrs.get('positions', getattr(self.instance, 'positions', [])):
            if (KIND[code] == 'so' and not so) or (KIND[code] == 'nso' and not nso):
                raise serializers.ValidationError({'positions': f'{code} does not match what the official applied as'})
        event = attrs.get('event', getattr(self.instance, 'event', None))
        if attrs.get('email') and contacts_expired(event):
            attrs['email'] = ''  # past the retention period no email address is kept
        official = attrs.get('official')
        if self.instance is None and OfficialApplication.objects.filter(event=event, official=official).exists():
            raise serializers.ValidationError({'officialId': 'This official already applied for the event'})
        return attrs


class CrewAssignmentSerializer(serializers.ModelSerializer):
    gameId = serializers.PrimaryKeyRelatedField(source='game', queryset=PlannedGame.objects.all())
    officialId = serializers.PrimaryKeyRelatedField(
        source='official', queryset=Official.objects.all(), allow_null=True, required=False)
    officialName = serializers.CharField(source='official_name', required=False, allow_blank=True)
    positionName = serializers.SerializerMethodField()
    slot = serializers.IntegerField(required=False, min_value=1)
    version = serializers.IntegerField(read_only=True)
    updatedBy = serializers.CharField(source='updated_by_name', read_only=True)
    updatedAt = serializers.DateTimeField(source='updated_at', read_only=True)

    class Meta:
        model = CrewAssignment
        fields = ['id', 'gameId', 'position', 'slot', 'positionName', 'officialId', 'officialName', 'pronouns', 'version', 'updatedBy', 'updatedAt']
        validators = []  # duplicates are checked in validate(), as an entry can have no official

    def get_positionName(self, obj):
        return NAMES.get(obj.position, obj.position)

    def validate_position(self, value):
        if value not in KIND:
            raise serializers.ValidationError('Unknown position')
        return value

    def validate(self, attrs):
        if self.instance is not None and 'game' in attrs and attrs['game'] != self.instance.game:
            raise serializers.ValidationError({'gameId': 'A crew position cannot be moved to another game'})
        game = attrs.get('game', getattr(self.instance, 'game', None))
        official = attrs.get('official', getattr(self.instance, 'official', None))
        position = attrs.get('position', getattr(self.instance, 'position', None))
        if position in SLOTS and attrs.get('slot', 0) > SLOTS[position]:
            raise serializers.ValidationError({'slot': f'{position} has {SLOTS[position]} place(s) in a game'})
        if official is not None and (self.instance is None or 'official' in attrs):
            application = OfficialApplication.objects.filter(event=game.event, official=official).first()
            if application is not None and application.status != OfficialApplication.ACTIVE:
                reason = 'withdrew the application' if application.status == OfficialApplication.WITHDRAWN else 'is not being considered'
                note = f' ({application.status_note})' if application.status_note else ''
                raise serializers.ValidationError({'officialId': f'{official.derby_name} {reason}{note} and cannot be put in the crew'})
        if official is not None:
            # Name and pronouns are copied when the official is chosen; later edits to them stay.
            if self.instance is None or 'official' in attrs:
                fill_blank(attrs, 'official_name', official.derby_name)
                if 'pronouns' not in attrs:
                    attrs['pronouns'] = official.pronouns
            others = CrewAssignment.objects.filter(game=game, official=official)
            if self.instance is not None:
                others = others.exclude(pk=self.instance.pk)
            if others.filter(position=position).exists():
                raise serializers.ValidationError({'position': 'This official already has this position in the game'})
            mixed = [a.position for a in others if KIND[a.position] != KIND[position]]
            if mixed:
                raise serializers.ValidationError({
                    'position': f'{official.derby_name} is already planned as {"skating" if KIND[mixed[0]] == "so" else "non-skating"} '
                                f'official ({mixed[0]}) in this game and cannot also be a {"skating" if KIND[position] == "so" else "non-skating"} official'})
        else:
            name = (attrs.get('official_name') or getattr(self.instance, 'official_name', '')).strip()
            if not name:
                raise serializers.ValidationError({'officialName': 'Choose an official or enter a name'})
            same = CrewAssignment.objects.filter(game=game, official__isnull=True, official_name__iexact=name)
            if self.instance is not None:
                same = same.exclude(pk=self.instance.pk)
            if same.filter(position=position).exists():
                raise serializers.ValidationError({'position': f'{name} already has this position in the game'})
            mixed = [a.position for a in same if KIND[a.position] != KIND[position]]
            if mixed:
                raise serializers.ValidationError({'position': f'{name} is already planned as {KIND_WORDS[KIND[mixed[0]]]} official ({mixed[0]}) in this game '
                                                               f'and cannot also be a {KIND_WORDS[KIND[position]]} official'})
        return attrs
