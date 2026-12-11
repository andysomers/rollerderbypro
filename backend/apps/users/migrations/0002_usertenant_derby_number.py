from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('users', '0001_initial'),
    ]

    operations = [
        migrations.AddField(
            model_name='usertenant',
            name='derby_number',
            field=models.CharField(blank=True, db_column='derbyNumber', default='', max_length=20),
        ),
    ]
