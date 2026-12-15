from django.db import migrations, models

# The categories that used to be hardcoded, with the names the app showed for them.
SEEDED = [('SKATE', 'Skate Skills'), ('CONTACT', 'Contact Skills'), ('THEORY', 'Gameplay & Strategy')]


def seed_categories(apps, schema_editor):
    """Add the three original categories, and one for any other value that rows already hold."""
    SkillCategory = apps.get_model('courses', 'SkillCategory')
    Course = apps.get_model('courses', 'Course')
    CourseSkill = apps.get_model('courses', 'CourseSkill')
    for code, name in SEEDED:
        SkillCategory.objects.get_or_create(code=code, defaults={'name': name})
    used = set(Course.objects.values_list('category', flat=True)) | set(CourseSkill.objects.values_list('category', flat=True))
    taken = set(SkillCategory.objects.values_list('name', flat=True))
    for code in sorted(value for value in used if value):
        if not SkillCategory.objects.filter(code=code).exists():
            name = code.title()[:50] if code.title()[:50] not in taken else code[:50]
            taken.add(name)
            SkillCategory.objects.create(code=code, name=name)


class Migration(migrations.Migration):

    dependencies = [
        ('courses', '0001_initial'),
    ]

    operations = [
        migrations.CreateModel(
            name='SkillCategory',
            fields=[
                ('id', models.BigAutoField(auto_created=True, primary_key=True, serialize=False, verbose_name='ID')),
                ('code', models.CharField(max_length=50, unique=True)),
                ('name', models.CharField(max_length=50, unique=True)),
            ],
            options={
                'db_table': 'skillCategory',
                'ordering': ['id'],
            },
        ),
        migrations.RunPython(seed_categories, migrations.RunPython.noop),
    ]
