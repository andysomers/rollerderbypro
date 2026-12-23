"""Serializers for planning models (camelCase, like the stats app)."""
import zoneinfo

from rest_framework import serializers

from apps.stats.models import Team, Skater

from .models import (
    MAX_CHARTER_SKATERS, Charter, CharterSkater, CrewAssignment, Event, EventCrew, EventCrewMember, EventRole, Official,
    OfficialApplication, PlannedGame,
)
from .positions import EVENT_ROLE_NAMES, HEAD_POSITIONS, EVENT_ROLE_SLOTS, KIND, LEGACY_POSITIONS, NAMES, SLOTS
from .purge import contacts_expired


LEGACY_CODES = {code for code, _, _ in LEGACY_POSITIONS}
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
    timeZone = serializers.CharField(source='time_zone', required=False, allow_blank=True, max_length=64)

    def validate_timeZone(self, value):
        if value:
            try:
                zoneinfo.ZoneInfo(value)
            except (zoneinfo.ZoneInfoNotFoundError, ValueError):
                raise serializers.ValidationError('Unknown time zone') from None
        return value

    class Meta:
        model = Event
        fields = ['id', 'name', 'startDate', 'endDate', 'venue', 'notes', 'contactRetentionWeeks', 'timeZone']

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
    eventId = serializers.PrimaryKeyRelatedField(source='event', queryset=Event.objects.all())
    derbyName = serializers.CharField(source='derby_name', max_length=100)
    leagueName = serializers.CharField(source='league_name', required=False, allow_blank=True)
    cvUrl = serializers.CharField(source='cv_url', required=False, allow_blank=True, max_length=500)
    experience = serializers.DictField(child=serializers.BooleanField(), required=False)

    class Meta:
        model = Official
        fields = ['id', 'eventId', 'derbyName', 'pronouns', 'leagueName', 'cvUrl', 'notes', 'experience']
        validators = []  # the duplicate check is in validate()

    def validate_experience(self, value):
        unknown = [code for code in value if code not in KIND]
        if unknown:
            raise serializers.ValidationError(f'Unknown positions: {", ".join(unknown)}')
        return value

    def validate_derbyName(self, value):
        value = ' '.join(value.split())
        if not value:
            raise serializers.ValidationError('A derby name is required')
        return value

    def validate(self, attrs):
        if self.instance is not None and 'event' in attrs and attrs['event'] != self.instance.event:
            raise serializers.ValidationError('An official cannot be moved to another event')
        event = attrs.get('event', getattr(self.instance, 'event', None))
        name = attrs.get('derby_name', getattr(self.instance, 'derby_name', None))
        clash = Official.objects.filter(event=event, derby_name__iexact=name)
        if self.instance is not None:
            clash = clash.exclude(pk=self.instance.pk)
        if clash.exists():
            raise serializers.ValidationError({'derbyName': 'An official with this derby name already exists in this event'})
        return attrs


class OfficialApplicationSerializer(serializers.ModelSerializer):
    eventId = serializers.PrimaryKeyRelatedField(source='event', queryset=Event.objects.all())
    officialId = serializers.PrimaryKeyRelatedField(source='official', queryset=Official.objects.all())
    appliesSo = serializers.BooleanField(source='applies_so', required=False)
    appliesNso = serializers.BooleanField(source='applies_nso', required=False)
    positions = serializers.ListField(child=serializers.CharField(), required=False)
    positionLevels = serializers.DictField(source='position_levels', child=serializers.IntegerField(min_value=1, max_value=2), required=False)
    statusNote = serializers.CharField(source='status_note', required=False, allow_blank=True, max_length=200)
    crewCount = serializers.SerializerMethodField()
    warnings = serializers.SerializerMethodField()

    class Meta:
        model = OfficialApplication
        fields = ['id', 'eventId', 'officialId', 'appliesSo', 'appliesNso', 'positions', 'positionLevels', 'remarks', 'email', 'status', 'statusNote', 'crewCount', 'warnings']
        validators = []  # the duplicate check is in validate()

    def to_representation(self, instance):
        data = super().to_representation(instance)
        if self.context.get('can_write') is False:
            data['email'] = ''  # the temporary email address is for editors only, not for view-only organisers
        return data

    def get_crewCount(self, obj):
        """In how many crew places the official is planned in this event (a withdrawn applicant must not be forgotten there)."""
        return CrewAssignment.objects.filter(official_id=obj.official_id, game__event_id=obj.event_id).count()

    def get_warnings(self, obj):
        """Guidelines that were bent by the last save (skating or non-skating is a guideline, not a rule), only on the answer to that save."""
        return getattr(obj, 'type_warnings', [])

    def create(self, validated_data):
        application = super().create(validated_data)
        application.type_warnings = self.type_warnings
        return application

    def update(self, instance, validated_data):
        application = super().update(instance, validated_data)
        application.type_warnings = self.type_warnings
        return application

    def validate_positionLevels(self, value):
        unknown = [code for code in value if code not in KIND]
        if unknown:
            raise serializers.ValidationError(f'Unknown positions: {", ".join(unknown)}')
        return value

    def validate_positions(self, value):
        unknown = [code for code in value if code not in KIND]
        if unknown:
            raise serializers.ValidationError(f'Unknown positions: {", ".join(unknown)}')
        return list(dict.fromkeys(value))

    def validate(self, attrs):
        if self.instance is not None and (
                ('event' in attrs and attrs['event'] != self.instance.event) or ('official' in attrs and attrs['official'] != self.instance.official)):
            raise serializers.ValidationError('An application cannot be moved to another event or official')
        positions = list(attrs.get('positions', getattr(self.instance, 'positions', [])))
        levels = attrs.get('position_levels', getattr(self.instance, 'position_levels', {}))
        if 'positions' in attrs and 'position_levels' not in attrs:
            levels = attrs['position_levels'] = {code: level for code, level in levels.items() if code in positions}  # a removed position loses its level
        # A position with a choice level is an applied position, whatever the list says.
        positions += [code for code in levels if code not in positions]
        if positions != list(attrs.get('positions', getattr(self.instance, 'positions', []))):
            attrs['positions'] = positions
        # Skating or non-skating is a guideline: someone who applies for a skating position counts as a skating official, whatever they ticked.
        self.type_warnings = []
        for kind, flag in (('so', 'applies_so'), ('nso', 'applies_nso')):
            if any(KIND[code] == kind for code in positions) and not attrs.get(flag, getattr(self.instance, flag, False)):
                attrs[flag] = True
                self.type_warnings.append(f'Applied for {KIND_WORDS[kind]} positions ({", ".join(c for c in positions if KIND[c] == kind)}), so counts as a {KIND_WORDS[kind]} official too')
        event = attrs.get('event', getattr(self.instance, 'event', None))
        if attrs.get('email') and contacts_expired(event):
            attrs['email'] = ''  # past the retention period no email address is kept
        official = attrs.get('official')
        if official is not None and official.event_id != event.id:
            raise serializers.ValidationError({'officialId': 'This official belongs to another event'})
        if self.instance is None and OfficialApplication.objects.filter(event=event, official=official).exists():
            raise serializers.ValidationError({'officialId': 'This official already applied for the event'})
        return attrs


def check_combination(name, held, position):
    """One official holds one position per game; only a head (HR, HNSO) may be combined with one other position, never skating with non-skating."""
    if not held:
        return
    mixed = [code for code in held if KIND[code] != KIND[position]]
    if mixed:
        raise serializers.ValidationError({'position': f'{name} is already planned as {KIND_WORDS[KIND[mixed[0]]]} official ({mixed[0]}) in this game '
                                                       f'and cannot also be a {KIND_WORDS[KIND[position]]} official'})
    if position in held:
        raise serializers.ValidationError({'position': f'{name} already has {position} in this game'})
    if len(held) > 1 or not ({position, held[0]} & HEAD_POSITIONS):
        raise serializers.ValidationError({'position': f'{name} already has {" and ".join(held)} in this game: an official holds one position per game, '
                                                       f'except a head ({", ".join(sorted(HEAD_POSITIONS))}), who may combine it with one other position'})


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
    choice = serializers.SerializerMethodField()
    warnings = serializers.SerializerMethodField()

    class Meta:
        model = CrewAssignment
        fields = ['id', 'gameId', 'position', 'slot', 'positionName', 'officialId', 'officialName', 'pronouns', 'version', 'updatedBy', 'updatedAt',
                  'choice', 'warnings']
        validators = []  # duplicates are checked in validate(), as an entry can have no official

    def get_positionName(self, obj):
        return NAMES.get(obj.position, obj.position)

    def application_of(self, obj):
        """The official's application for the game's event (one query per event and serializer, however many places are listed)."""
        if obj.official_id is None:
            return None
        cache = self.root.__dict__.setdefault('_applications', {})
        if obj.game.event_id not in cache:
            cache[obj.game.event_id] = {a.official_id: a for a in OfficialApplication.objects.filter(event_id=obj.game.event_id)}
        return cache[obj.game.event_id].get(obj.official_id)

    def get_choice(self, obj):
        """How the official's application matches this place: first, second, applied (no choice level known), not-applied, or None without an application."""
        application = self.application_of(obj)
        if application is None:
            return None
        if obj.position not in application.positions:
            return 'not-applied'
        return {1: 'first', 2: 'second'}.get(application.position_levels.get(obj.position), 'applied')

    def get_warnings(self, obj):
        """Guidelines that are bent (never a refusal): the official did not apply for this position."""
        application = self.application_of(obj)
        if application is not None and obj.position not in application.positions:
            return [f'{obj.official_name or "This official"} did not apply for {obj.position}']
        return []

    def validate_position(self, value):
        if value not in KIND:
            raise serializers.ValidationError('Unknown position')
        if value in LEGACY_CODES and not (self.instance is not None and self.instance.position == value):
            raise serializers.ValidationError(f'{value} is not a place on a game crew')
        return value

    def validate(self, attrs):
        if self.instance is not None and 'game' in attrs and attrs['game'] != self.instance.game:
            raise serializers.ValidationError({'gameId': 'A crew position cannot be moved to another game'})
        game = attrs.get('game', getattr(self.instance, 'game', None))
        official = attrs.get('official', getattr(self.instance, 'official', None))
        position = attrs.get('position', getattr(self.instance, 'position', None))
        if position in SLOTS and attrs.get('slot', 0) > SLOTS[position]:
            raise serializers.ValidationError({'slot': f'{position} has {SLOTS[position]} place(s) in a game'})
        if official is not None and official.event_id != game.event_id:
            raise serializers.ValidationError({'officialId': 'This official belongs to another event'})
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
            check_combination(official.derby_name, [o.position for o in others], position)
        else:
            name = (attrs.get('official_name') or getattr(self.instance, 'official_name', '')).strip()
            if not name:
                raise serializers.ValidationError({'officialName': 'Choose an official or enter a name'})
            same = CrewAssignment.objects.filter(game=game, official__isnull=True, official_name__iexact=name)
            if self.instance is not None:
                same = same.exclude(pk=self.instance.pk)
            check_combination(name, [o.position for o in same], position)
        return attrs


def inactive_reason(official, event):
    """Why an official cannot be planned for the event (a withdrawn or excluded application), or None."""
    application = OfficialApplication.objects.filter(event=event, official=official).first()
    if application is None or application.status == OfficialApplication.ACTIVE:
        return None
    reason = 'withdrew the application' if application.status == OfficialApplication.WITHDRAWN else 'is not being considered'
    note = f' ({application.status_note})' if application.status_note else ''
    return f'{official.derby_name} {reason}{note} and cannot be planned'


class EventCrewMemberSerializer(serializers.ModelSerializer):
    """An official in an event crew, for one game position."""
    crewId = serializers.PrimaryKeyRelatedField(source='crew', queryset=EventCrew.objects.all())
    officialId = serializers.PrimaryKeyRelatedField(source='official', queryset=Official.objects.all())
    officialName = serializers.CharField(source='official_name', required=False, allow_blank=True)
    isHead = serializers.SerializerMethodField()
    pinSlot = serializers.IntegerField(source='pin_slot', required=False, allow_null=True, min_value=1)
    positionName = serializers.SerializerMethodField()
    choice = serializers.SerializerMethodField()

    class Meta:
        model = EventCrewMember
        fields = ['id', 'crewId', 'officialId', 'officialName', 'pronouns', 'position', 'positionName', 'isHead', 'pinSlot', 'choice']
        validators = []

    def get_isHead(self, obj):
        return obj.position in HEAD_POSITIONS

    def get_positionName(self, obj):
        return NAMES.get(obj.position, obj.position)

    def get_choice(self, obj):
        """How the position matches the official's application: first, second, applied, not-applied, or None without an application."""
        cache = self.root.__dict__.setdefault('_applications', {})
        if obj.crew.event_id not in cache:
            cache[obj.crew.event_id] = {a.official_id: a for a in OfficialApplication.objects.filter(event_id=obj.crew.event_id)}
        application = cache[obj.crew.event_id].get(obj.official_id)
        if application is None:
            return None
        if obj.position not in application.positions:
            return 'not-applied'
        return {1: 'first', 2: 'second'}.get(application.position_levels.get(obj.position), 'applied')

    def validate_position(self, value):
        if value not in KIND or value in LEGACY_CODES:
            raise serializers.ValidationError('Unknown position')
        return value

    def validate(self, attrs):
        instance = self.instance
        if instance is not None and 'crew' in attrs and attrs['crew'] != instance.crew:
            raise serializers.ValidationError({'crewId': 'A member cannot be moved to another crew'})
        crew = attrs.get('crew', getattr(instance, 'crew', None))
        official = attrs.get('official', getattr(instance, 'official', None))
        position = attrs.get('position', getattr(instance, 'position', None))
        pin_slot = attrs.get('pin_slot', getattr(instance, 'pin_slot', None))
        if pin_slot is not None and pin_slot > SLOTS[position]:
            raise serializers.ValidationError({'pinSlot': f'{position} has {SLOTS[position]} place(s) in a game'})
        if official is not None and official.event_id != crew.event_id:
            raise serializers.ValidationError({'officialId': 'This official belongs to another event'})
        if instance is None or 'official' in attrs:
            reason = inactive_reason(official, crew.event)
            if reason:
                raise serializers.ValidationError({'officialId': reason})
            fill_blank(attrs, 'official_name', official.derby_name)
            if 'pronouns' not in attrs:
                attrs['pronouns'] = official.pronouns
        others = EventCrewMember.objects.filter(crew=crew)
        if instance is not None:
            others = others.exclude(pk=instance.pk)
        if others.filter(official=official, position=position).exists():
            raise serializers.ValidationError({'position': f'{official.derby_name} already has {position} in this crew'})
        if pin_slot is not None and others.filter(position=position, pin_slot=pin_slot).exists():
            raise serializers.ValidationError({'pinSlot': f'{position} {pin_slot} is already pinned to someone else in this crew'})
        return attrs


class EventCrewSerializer(serializers.ModelSerializer):
    eventId = serializers.PrimaryKeyRelatedField(source='event', queryset=Event.objects.all())
    sortOrder = serializers.IntegerField(source='sort_order', required=False, min_value=0)
    members = serializers.SerializerMethodField()
    gameIds = serializers.SerializerMethodField()

    class Meta:
        model = EventCrew
        fields = ['id', 'eventId', 'name', 'sortOrder', 'members', 'gameIds']

    def get_members(self, obj):
        return EventCrewMemberSerializer(obj.members.all(), many=True).data

    def get_gameIds(self, obj):
        return sorted(link.game_id for link in obj.game_links.all())

    def validate_name(self, value):
        value = ' '.join(value.split())
        if not value:
            raise serializers.ValidationError('A crew needs a name')
        return value

    def validate(self, attrs):
        if self.instance is not None and 'event' in attrs and attrs['event'] != self.instance.event:
            raise serializers.ValidationError({'eventId': 'A crew cannot be moved to another event'})
        event = attrs.get('event', getattr(self.instance, 'event', None))
        name = attrs.get('name')
        if name is not None:
            same = EventCrew.objects.filter(event=event, name__iexact=name)
            if self.instance is not None:
                same = same.exclude(pk=self.instance.pk)
            if same.exists():
                raise serializers.ValidationError({'name': 'Another crew in this event has this name'})
        return attrs


class EventRoleSerializer(serializers.ModelSerializer):
    eventId = serializers.PrimaryKeyRelatedField(source='event', queryset=Event.objects.all())
    officialId = serializers.PrimaryKeyRelatedField(source='official', queryset=Official.objects.all())
    officialName = serializers.CharField(source='official_name', required=False, allow_blank=True)
    slot = serializers.IntegerField(required=False, min_value=1)
    roleName = serializers.SerializerMethodField()

    class Meta:
        model = EventRole
        fields = ['id', 'eventId', 'role', 'roleName', 'slot', 'officialId', 'officialName', 'pronouns']
        validators = []

    def get_roleName(self, obj):
        return EVENT_ROLE_NAMES.get(obj.role, obj.role)

    def validate_role(self, value):
        if value not in EVENT_ROLE_NAMES:
            raise serializers.ValidationError('Unknown role')
        return value

    def validate(self, attrs):
        instance = self.instance
        event = attrs.get('event', getattr(instance, 'event', None))
        official = attrs.get('official', getattr(instance, 'official', None))
        role = attrs.get('role', getattr(instance, 'role', None))
        if instance is not None and 'event' in attrs and attrs['event'] != instance.event:
            raise serializers.ValidationError({'eventId': 'A role cannot be moved to another event'})
        if attrs.get('slot', 0) > EVENT_ROLE_SLOTS[role]:
            raise serializers.ValidationError({'slot': f'{role} has {EVENT_ROLE_SLOTS[role]} place(s) in an event'})
        if 'slot' not in attrs and (instance is None or role != instance.role):  # the lowest free place (also when the role changes)
            taken = set(EventRole.objects.filter(event=event, role=role).exclude(pk=getattr(instance, 'pk', None)).values_list('slot', flat=True))
            slot = next((n for n in range(1, EVENT_ROLE_SLOTS[role] + 1) if n not in taken), None)
            if slot is None:
                raise serializers.ValidationError({'role': f'All {EVENT_ROLE_SLOTS[role]} place(s) for {role} are filled'})
            attrs['slot'] = slot
        if official is not None and official.event_id != event.id:
            raise serializers.ValidationError({'officialId': 'This official belongs to another event'})
        if instance is None or 'official' in attrs:
            reason = inactive_reason(official, event)
            if reason:
                raise serializers.ValidationError({'officialId': reason})
            fill_blank(attrs, 'official_name', official.derby_name)
            if 'pronouns' not in attrs:
                attrs['pronouns'] = official.pronouns
        others = EventRole.objects.filter(event=event, role=role, official=official)
        if instance is not None:
            others = others.exclude(pk=instance.pk)
        if others.exists():
            raise serializers.ValidationError({'officialId': f'{official.derby_name} already has {role} in this event'})
        return attrs
