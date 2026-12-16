from html import escape

from django.db import migrations


def plain_text_to_html(text):
    """Escape the text and make one paragraph of each line."""
    lines = [line for line in text.replace('\r\n', '\n').replace('\r', '\n').split('\n') if line.strip()]
    return ''.join(f'<p>{escape(line, quote=False)}</p>' for line in lines)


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
