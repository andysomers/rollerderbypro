from django.db import migrations, models


def cue_field(column):
    return models.CharField(blank=True, db_column=column, db_default='', default='', max_length=50)


class Migration(migrations.Migration):

    dependencies = [
        ('stats', '0004_game_color_copies'),
    ]

    operations = [
        migrations.AddField('team', 'name_cues', models.JSONField(blank=True, db_column='nameCues', null=True)),
        migrations.AddField('game', 'name_cue_1', cue_field('nameCue1')),
        migrations.AddField('game', 'name_cue_2', cue_field('nameCue2')),
    ]
