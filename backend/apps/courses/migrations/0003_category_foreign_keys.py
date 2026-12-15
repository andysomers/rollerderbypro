import django.db.models.deletion
from django.db import migrations, models


def blank_to_null(apps, schema_editor):
    apps.get_model('courses', 'CourseSkill').objects.filter(category='').update(category=None)


def null_to_blank(apps, schema_editor):
    apps.get_model('courses', 'CourseSkill').objects.filter(category=None).update(category='')


class Migration(migrations.Migration):
    """Courses and skills point at a category row by its code. Their codes stay as they are, so nothing is lost."""

    dependencies = [
        ('courses', '0002_skillcategory'),
    ]

    operations = [
        migrations.AlterField(
            model_name='courseskill',
            name='category',
            field=models.CharField(blank=True, max_length=20, null=True),
        ),
        migrations.RunPython(blank_to_null, null_to_blank),
        migrations.AlterField(
            model_name='course',
            name='category',
            field=models.ForeignKey(
                db_column='category', on_delete=django.db.models.deletion.PROTECT, related_name='courses',
                to='courses.skillcategory', to_field='code',
            ),
        ),
        migrations.AlterField(
            model_name='courseskill',
            name='category',
            field=models.ForeignKey(
                blank=True, db_column='category', null=True, on_delete=django.db.models.deletion.PROTECT,
                related_name='course_skills', to='courses.skillcategory', to_field='code',
            ),
        ),
    ]
