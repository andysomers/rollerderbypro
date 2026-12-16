"""Skill descriptions are HTML from the rich text editor; old plain text is converted by a data migration."""
import importlib

from django.apps import apps
from rest_framework import status

from .models import CourseSkill
from .test_writes import WriteTestCase

migration = importlib.import_module('apps.courses.migrations.0004_skill_description_html')


class SkillDescriptionTests(WriteTestCase):
    url = '/api/courses/course-skills/'

    def setUp(self):
        super().setUp()
        self.course = self.make_course('Home Course')
        self.skill = self.make_skill(self.course, 'Hockey Stop', description='old')

    def save(self, description):
        response = self.client.put(f'{self.url}?id={self.skill.id}', {'description': description}, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.skill.refresh_from_db()
        return self.skill.description

    def test_html_description_is_stored_as_sent(self):
        self.assertEqual(self.save('<p>Lean <strong>forward</strong></p>'), '<p>Lean <strong>forward</strong></p>')

    def test_empty_editor_content_is_stored_as_empty_string(self):
        for empty in ('<p></p>', '<p><br></p>', ' <p>&nbsp;</p> ', ''):
            self.assertEqual(self.save(empty), '', empty)

    def test_scripts_handlers_links_and_images_are_removed(self):
        saved = self.save('<p onclick="x()">Hi <a href="javascript:x()">link</a><img src=x onerror=x()></p><script>x()</script>')
        self.assertEqual(saved, '<p>Hi <a rel="noopener noreferrer">link</a></p>')

    def test_headings_underline_links_and_tables_are_kept_but_not_unsafe_links(self):
        html = ('<h2>Stops</h2><p><u>Lean</u> <a href="https://example.com/x" rel="noopener noreferrer">video</a> '
                '<a href="mailto:a@b.c" rel="noopener noreferrer">mail</a></p>'
                '<table><tbody><tr><th colspan="1" rowspan="1"><p>A</p></th></tr><tr><td><p>1</p></td></tr></tbody></table>')
        self.assertEqual(self.save(html), html)
        self.assertEqual(self.save('<a href="javascript:x()">x</a>'), '<a rel="noopener noreferrer">x</a>')

    def test_migration_turns_plain_text_into_escaped_paragraphs(self):
        self.skill.description = 'Line one\nLine <two> & more\n\nLine three'
        self.skill.save()
        other = self.make_skill(self.course, 'Empty', description='')

        migration.to_html(apps, None)

        self.skill.refresh_from_db()
        self.assertEqual(self.skill.description, '<p>Line one</p><p>Line &lt;two&gt; &amp; more</p><p>Line three</p>')
        self.assertEqual(CourseSkill.objects.get(pk=other.pk).description, '')
