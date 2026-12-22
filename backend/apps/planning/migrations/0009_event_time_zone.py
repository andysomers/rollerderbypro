from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ("planning", "0008_event_crews"),
    ]

    operations = [
        migrations.AddField(
            model_name="event",
            name="time_zone",
            field=models.CharField(blank=True, db_column="timeZone", default="", max_length=64),
        ),
    ]
