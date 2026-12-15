"""Tests for the course categories: the shared list, adding from the course forms, and the administrators' rename and delete."""
from django.db import connection
from django.db.migrations.executor import MigrationExecutor
from django.test import TransactionTestCase
from rest_framework import status
from rest_framework.test import APIClient

from apps.users.models import User

from .models import Course, CourseSkill, SkillCategory
from .tests import CoursesAPITestCase

URL = '/api/courses/skill-category/'


class CategoryListTests(CoursesAPITestCase):
    def test_the_original_categories_are_there_with_their_names(self):
        response = self.client.get(URL)

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([(c['code'], c['name']) for c in response.data],
                         [('SKATE', 'Skate Skills'), ('CONTACT', 'Contact Skills'), ('THEORY', 'Gameplay & Strategy')])

    def test_any_signed_in_user_can_read_them_but_anonymous_cannot(self):
        self.set_token_for(self.no_role_user)
        self.assertEqual(self.client.get(URL).status_code, status.HTTP_200_OK)
        self.assertEqual(APIClient().get(URL).status_code, status.HTTP_401_UNAUTHORIZED)

    def test_courses_and_skills_show_the_category_name(self):
        course = Course.objects.create(display_name='Stops', category_id='THEORY')
        course.tenants.add(self.tenant_home)
        CourseSkill.objects.create(course=course, display_name='Plow', category_id='CONTACT')
        CourseSkill.objects.create(course=course, display_name='Loose')

        course_data = self.client.get(f'/api/courses/courses/?id={course.id}').data
        skills = {s['displayName']: s for s in self.client.get(f'/api/courses/course-skills/?courseId={course.id}').data}

        self.assertEqual((course_data['category'], course_data['categoryName']), ('THEORY', 'Gameplay & Strategy'))
        self.assertEqual((skills['Plow']['category'], skills['Plow']['categoryName']), ('CONTACT', 'Contact Skills'))
        self.assertEqual((skills['Loose']['category'], skills['Loose']['categoryName']), (None, ''))

    def test_a_new_category_can_be_used_for_a_course_and_a_skill(self):
        code = self.client.post(URL, {'name': 'Jammer Skills'}, format='json').data['code']

        course = self.client.post('/api/courses/courses/', {
            'displayName': 'Jamming', 'category': code, 'isContactSafe': False, 'isActive': True}, format='json')
        skill = self.client.post('/api/courses/course-skills/', {
            'courseId': course.data['id'], 'displayName': 'Apex jump', 'category': code, 'isActive': True}, format='json')

        self.assertEqual(course.status_code, status.HTTP_201_CREATED)
        self.assertEqual(course.data['categoryName'], 'Jammer Skills')
        self.assertEqual(skill.status_code, status.HTTP_201_CREATED)
        self.assertEqual(skill.data['categoryName'], 'Jammer Skills')


class CategoryWriteTests(CoursesAPITestCase):
    def setUp(self):
        super().setUp()
        self.admin = User.objects.create_user(username='admin', password='x', display_name='Admin', is_administrator=True)
        self.admin.tenants.add(self.tenant_home)
        self.admin.current_tenant = self.tenant_home
        self.admin.save(update_fields=['current_tenant'])

    def test_a_trainer_can_add_a_category(self):
        response = self.client.post(URL, {'name': '  Jammer Skills '}, format='json')

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['name'], 'Jammer Skills')
        self.assertEqual(SkillCategory.objects.get(id=response.data['id']).name, 'Jammer Skills')

    def test_a_skater_cannot_add_a_category(self):
        self.set_token_for(self.readonly_user)

        self.assertEqual(self.client.post(URL, {'name': 'Mine'}, format='json').status_code, status.HTTP_403_FORBIDDEN)
        self.assertFalse(SkillCategory.objects.filter(name='Mine').exists())

    def test_a_name_must_be_given_and_unique_ignoring_case(self):
        for payload in ({}, {'name': '   '}, {'name': 'skate skills'}):
            with self.subTest(payload=payload):
                response = self.client.post(URL, payload, format='json')
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn('name', response.data)
        self.assertEqual(SkillCategory.objects.count(), 3)

    def test_an_administrator_renames_a_category_and_courses_follow(self):
        course = Course.objects.create(display_name='Stops', category_id='SKATE')
        course.tenants.add(self.tenant_home)
        category = SkillCategory.objects.get(code='SKATE')
        self.set_token_for(self.admin)

        response = self.client.put(f'{URL}?id={category.id}', {'name': 'Skating'}, format='json')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual((response.data['code'], response.data['name']), ('SKATE', 'Skating'))
        self.assertEqual(self.client.get(f'/api/courses/courses/?id={course.id}').data['categoryName'], 'Skating')

    def test_a_category_can_be_saved_under_its_own_name_but_not_under_another(self):
        category = SkillCategory.objects.get(code='SKATE')
        self.set_token_for(self.admin)

        own = self.client.put(f'{URL}?id={category.id}', {'name': 'SKATE SKILLS'}, format='json')
        taken = self.client.put(f'{URL}?id={category.id}', {'name': 'contact skills'}, format='json')

        self.assertEqual(own.status_code, status.HTTP_200_OK)
        self.assertEqual(taken.status_code, status.HTTP_400_BAD_REQUEST)

    def test_only_administrators_rename_or_delete(self):
        category = SkillCategory.objects.create(code='x', name='Extra')

        for user in (self.user, self.readonly_user):
            self.set_token_for(user)
            self.assertEqual(self.client.put(f'{URL}?id={category.id}', {'name': 'Y'}, format='json').status_code,
                             status.HTTP_403_FORBIDDEN)
            self.assertEqual(self.client.delete(f'{URL}?id={category.id}').status_code, status.HTTP_403_FORBIDDEN)
        category.refresh_from_db()
        self.assertEqual(category.name, 'Extra')

    def test_an_unused_category_is_deleted(self):
        category = SkillCategory.objects.create(code='x', name='Extra')
        self.set_token_for(self.admin)

        self.assertEqual(self.client.delete(f'{URL}?id={category.id}').status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(SkillCategory.objects.filter(id=category.id).exists())

    def test_a_category_in_use_by_a_course_or_a_skill_is_kept(self):
        course = Course.objects.create(display_name='Stops', category_id='SKATE')
        CourseSkill.objects.create(course=course, display_name='Plow', category_id='CONTACT')
        self.set_token_for(self.admin)

        for code in ('SKATE', 'CONTACT'):
            with self.subTest(code=code):
                response = self.client.delete(f'{URL}?id={SkillCategory.objects.get(code=code).id}')
                self.assertEqual(response.status_code, status.HTTP_409_CONFLICT)
                self.assertTrue(SkillCategory.objects.filter(code=code).exists())

    def test_missing_or_unknown_ids(self):
        self.set_token_for(self.admin)

        self.assertEqual(self.client.delete(URL).status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(self.client.delete(f'{URL}?id=99999').status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(self.client.put(f'{URL}?id=abc', {'name': 'X'}, format='json').status_code, status.HTTP_404_NOT_FOUND)

    def test_a_course_needs_an_existing_category(self):
        for category in ('', 'BOGUS'):
            with self.subTest(category=category):
                response = self.client.post('/api/courses/courses/', {
                    'displayName': 'X', 'category': category, 'isContactSafe': False, 'isActive': True}, format='json')
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn('category', response.data)


class CategoryMigrationTests(TransactionTestCase):
    """Courses and skills made before the categories table keep their category, whatever the value was."""

    def migrate(self, target):
        executor = MigrationExecutor(connection)
        executor.migrate([('courses', target)])
        return executor.loader.project_state([('courses', target)]).apps

    def tearDown(self):
        MigrationExecutor(connection).migrate(MigrationExecutor(connection).loader.graph.leaf_nodes())

    def test_existing_rows_keep_their_category(self):
        old = self.migrate('0001_initial')
        Course, CourseSkill = old.get_model('courses', 'Course'), old.get_model('courses', 'CourseSkill')
        skate = Course.objects.create(display_name='Stops', category='SKATE')
        odd = Course.objects.create(display_name='Odd', category='SPECIAL')
        CourseSkill.objects.create(course=skate, display_name='Plow', category='SKATE')
        CourseSkill.objects.create(course=skate, display_name='Loose', category='')
        CourseSkill.objects.create(course=odd, display_name='Trick', category='CONTACT')

        new = self.migrate('0003_category_foreign_keys')
        Course, CourseSkill = new.get_model('courses', 'Course'), new.get_model('courses', 'CourseSkill')
        Category = new.get_model('courses', 'SkillCategory')

        self.assertEqual(set(Category.objects.values_list('code', 'name')), {
            ('SKATE', 'Skate Skills'), ('CONTACT', 'Contact Skills'), ('THEORY', 'Gameplay & Strategy'),
            ('SPECIAL', 'Special')})
        self.assertEqual(dict(Course.objects.values_list('display_name', 'category_id')), {'Stops': 'SKATE', 'Odd': 'SPECIAL'})
        self.assertEqual(dict(CourseSkill.objects.values_list('display_name', 'category_id')),
                         {'Plow': 'SKATE', 'Loose': None, 'Trick': 'CONTACT'})
