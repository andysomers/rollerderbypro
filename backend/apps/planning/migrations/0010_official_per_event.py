"""Officials belong to one event (no league-wide pool): every shared official is split into one record per event that uses it."""
from django.db import migrations, models
import django.db.models.deletion


def split_officials(apps, schema_editor):
    Official = apps.get_model('planning', 'Official')
    Application = apps.get_model('planning', 'OfficialApplication')
    Assignment = apps.get_model('planning', 'CrewAssignment')
    Member = apps.get_model('planning', 'EventCrewMember')
    Role = apps.get_model('planning', 'EventRole')
    GameCrew = apps.get_model('planning', 'GameCrew')
    Change = apps.get_model('planning', 'CrewChange')

    uses = {}  # official id -> {event id}

    def use(official_id, event_id):
        if official_id and event_id:
            uses.setdefault(official_id, set()).add(event_id)

    for official_id, event_id in Application.objects.values_list('official_id', 'event_id'):
        use(official_id, event_id)
    for official_id, event_id in Assignment.objects.filter(official__isnull=False).values_list('official_id', 'game__event_id'):
        use(official_id, event_id)
    for official_id, event_id in Member.objects.filter(official__isnull=False).values_list('official_id', 'crew__event_id'):
        use(official_id, event_id)
    for official_id, event_id in Role.objects.filter(official__isnull=False).values_list('official_id', 'event_id'):
        use(official_id, event_id)
    for link in GameCrew.objects.select_related('game'):
        for pin in link.pins:
            use(pin.get('officialId'), link.game.event_id)

    copies = {}  # (official id, event id) -> official id of the record for that event
    for official in Official.objects.order_by('id'):
        events = sorted(uses.get(official.id, ()))
        if not events:
            continue  # never used by an event: it has no place without a pool
        first, rest = events[0], events[1:]
        for event_id in rest:
            copy = Official.objects.get(pk=official.pk)
            copy.pk = None
            copy.event_id = event_id
            copy.save()
            copies[(official.id, event_id)] = copy.id
        official.event_id = first
        official.save(update_fields=['event'])
        copies[(official.id, first)] = official.id

    def target(official_id, event_id):
        return copies.get((official_id, event_id))

    for application in Application.objects.all():
        new = target(application.official_id, application.event_id)
        if new != application.official_id:
            Application.objects.filter(pk=application.pk).update(official_id=new)
    for entry in Assignment.objects.filter(official__isnull=False).select_related('game'):
        new = target(entry.official_id, entry.game.event_id)
        if new != entry.official_id:
            Assignment.objects.filter(pk=entry.pk).update(official_id=new)
    for member in Member.objects.filter(official__isnull=False).select_related('crew'):
        new = target(member.official_id, member.crew.event_id)
        if new != member.official_id:
            Member.objects.filter(pk=member.pk).update(official_id=new)
    for role in Role.objects.filter(official__isnull=False):
        new = target(role.official_id, role.event_id)
        if new != role.official_id:
            Role.objects.filter(pk=role.pk).update(official_id=new)
    for link in GameCrew.objects.select_related('game'):
        pins = [{**pin, 'officialId': target(pin['officialId'], link.game.event_id) if pin.get('officialId') else None} for pin in link.pins]
        if pins != link.pins:
            GameCrew.objects.filter(pk=link.pk).update(pins=pins)
    for change in Change.objects.select_related('game'):
        event_id = change.event_id or (change.game.event_id if change.game_id else None)
        updated = {}
        for field in ('before', 'after'):
            value = getattr(change, field)
            if isinstance(value, dict) and value.get('officialId'):
                updated[field] = {**value, 'officialId': target(value['officialId'], event_id)}
        if updated:
            Change.objects.filter(pk=change.pk).update(**updated)

    Official.objects.filter(event__isnull=True).delete()


class Migration(migrations.Migration):

    dependencies = [
        ('planning', '0009_event_time_zone'),
    ]

    operations = [
        migrations.AddField(
            model_name='official',
            name='event',
            field=models.ForeignKey(null=True, db_column='eventId', on_delete=django.db.models.deletion.CASCADE, related_name='officials', to='planning.event'),
        ),
        migrations.RunPython(split_officials, migrations.RunPython.noop),
        migrations.RemoveField(model_name='official', name='tenant'),
        migrations.AlterField(
            model_name='official',
            name='event',
            field=models.ForeignKey(db_column='eventId', on_delete=django.db.models.deletion.CASCADE, related_name='officials', to='planning.event'),
        ),
        migrations.AlterUniqueTogether(name='official', unique_together={('event', 'derby_name')}),
    ]
