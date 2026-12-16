from django.db import migrations

from apps.courses.html import plain_text_to_html


def to_html(apps, schema_editor):
    CourseSkill = apps.get_model('courses', 'CourseSkill')
    for skill in CourseSkill.objects.exclude(description='').only('id', 'description').iterator():
        CourseSkill.objects.filter(pk=skill.pk).update(description=plain_text_to_html(skill.description))


class Migration(migrations.Migration):
    """Skill descriptions are edited with a rich text editor and stored as HTML. Existing plain text becomes paragraphs."""

    dependencies = [
        ('courses', '0003_category_foreign_keys'),
    ]

    operations = [
        migrations.RunPython(to_html, migrations.RunPython.noop),
    ]
