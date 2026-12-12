from django.db import migrations, models


def copy_colors(apps, schema_editor):
    Game = apps.get_model('stats', 'Game')
    for color in apps.get_model('stats', 'TeamColor').objects.all():
        for team in (1, 2):
            Game.objects.filter(**{f'team_color_{team}': color.code}).update(
                **{f'team_color_name_{team}': color.name, f'team_color_hex_{team}': color.hex})


def color_field(column, max_length):
    return models.CharField(blank=True, db_column=column, db_default='', default='', max_length=max_length)


class Migration(migrations.Migration):

    dependencies = [
        ('stats', '0003_global_teamcolor'),
    ]

    operations = [
        migrations.AddField('game', 'team_color_name_1', color_field('teamColorName1', 50)),
        migrations.AddField('game', 'team_color_hex_1', color_field('teamColorHex1', 7)),
        migrations.AddField('game', 'team_color_name_2', color_field('teamColorName2', 50)),
        migrations.AddField('game', 'team_color_hex_2', color_field('teamColorHex2', 7)),
        migrations.RunPython(copy_colors, migrations.RunPython.noop),
    ]
