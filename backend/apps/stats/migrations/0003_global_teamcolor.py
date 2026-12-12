from django.db import migrations, models

# The colors that used to be hardcoded in the web app; games already refer to these codes.
COLORS = [
    ('black', 'Black', '#000000'),
    ('blue', 'Blue', '#3333ff'),
    ('brown', 'Brown', '#aa5500'),
    ('green', 'Green', '#55aa00'),
    ('orange', 'Orange', '#ffa500'),
    ('pink', 'Pink', '#ff77cc'),
    ('purple', 'Purple', '#990099'),
    ('red', 'Red', '#cc0000'),
    ('white', 'White', '#ffffff'),
    ('yellow', 'Yellow', '#eeee00'),
]


def fill_colors(apps, schema_editor):
    TeamColor = apps.get_model('stats', 'TeamColor')
    for color in TeamColor.objects.all():
        color.code = f'custom-{color.id}'  # how games refer to colors added before this migration
        color.save(update_fields=['code'])
    TeamColor.objects.bulk_create(TeamColor(code=code, name=name, hex=hex) for code, name, hex in COLORS)


class Migration(migrations.Migration):

    dependencies = [
        ('stats', '0002_teamcolor'),
    ]

    operations = [
        migrations.AlterUniqueTogether(
            name='teamcolor',
            unique_together=set(),
        ),
        migrations.RemoveField(
            model_name='teamcolor',
            name='tenant',
        ),
        migrations.AddField(
            model_name='teamcolor',
            name='code',
            field=models.CharField(max_length=50, null=True),
        ),
        migrations.RunPython(fill_colors, migrations.RunPython.noop),
        migrations.AlterField(
            model_name='teamcolor',
            name='code',
            field=models.CharField(max_length=50, unique=True),
        ),
        migrations.AlterField(
            model_name='teamcolor',
            name='name',
            field=models.CharField(max_length=50, unique=True),
        ),
        migrations.AlterModelOptions(
            name='teamcolor',
            options={'ordering': ['id']},
        ),
    ]
