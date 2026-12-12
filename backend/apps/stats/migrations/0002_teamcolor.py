import django.core.validators
import django.db.models.deletion
from django.db import migrations, models


class Migration(migrations.Migration):

    dependencies = [
        ('stats', '0001_initial'),
        ('users', '0001_initial'),
    ]

    operations = [
        migrations.CreateModel(
            name='TeamColor',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('name', models.CharField(max_length=50)),
                ('hex', models.CharField(max_length=7, validators=[django.core.validators.RegexValidator('^#[0-9a-fA-F]{6}\\Z')])),
                ('tenant', models.ForeignKey(db_column='tenantId', on_delete=django.db.models.deletion.CASCADE, related_name='team_colors', to='users.tenant')),
            ],
            options={
                'db_table': 'teamColor',
                'ordering': ['name'],
                'unique_together': {('tenant', 'name')},
            },
        ),
    ]
