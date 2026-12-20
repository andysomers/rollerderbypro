"""Serializers for planning models (camelCase, like the stats app)."""
from rest_framework import serializers

from apps.stats.models import Team, Skater

from .models import MAX_CHARTER_SKATERS, Charter, CharterSkater, Event, PlannedGame


def fill_blank(attrs, field, value):
    """Copy a name from a linked record when the client sent none (or an empty one)."""
    if not attrs.get(field):
        attrs[field] = value


class EventSerializer(serializers.ModelSerializer):
    startDate = serializers.DateField(source='start_date')
    endDate = serializers.DateField(source='end_date')
    contactRetentionWeeks = serializers.IntegerField(
        source='contact_retention_weeks', min_value=0, max_value=52, required=False)

    class Meta:
        model = Event
        fields = ['id', 'name', 'startDate', 'endDate', 'venue', 'notes', 'contactRetentionWeeks']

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
                fill_blank(attrs, f'{side}_team_name', charter.team_name)
            team = attrs.get(f'{side}_team')
            if team is not None:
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
