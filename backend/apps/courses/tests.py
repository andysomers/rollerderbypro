"""Tests for courses module with tenant-aware access."""
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APITestCase

from apps.users.models import Tenant, User
from apps.users.testing import ActionsAPITestCase

from .models import Course, CourseParticipant, CourseSkill, CourseSkillUser, SkillCategory


class CourseModelTest(TestCase):
    def test_create_course(self):
        course = Course.objects.create(
            display_name='Test Course',
            description='A test course',
            category=SkillCategory.SKATE,
            is_contact_safe=True,
        )
        self.assertEqual(course.display_name, 'Test Course')


class CoursesAPITestCase(APITestCase):
    def setUp(self):
        self.tenant_home, _ = Tenant.objects.get_or_create(name='Home League')
        self.tenant_away, _ = Tenant.objects.get_or_create(name='Away League', defaults={'description': 'Second league'})
        self.tenant_other, _ = Tenant.objects.get_or_create(name='OTHER', defaults={'description': 'Other'})

        self.user = User.objects.create_user(
            username='trainer',
            password='testpass123',
            display_name='Trainer',
            is_trainer=True,
        )
        self.user.tenants.add(self.tenant_home, self.tenant_away)
        self.user.current_tenant = self.tenant_home
        self.user.save(update_fields=['current_tenant'])

        self.readonly_user = User.objects.create_user(
            username='readonly',
            password='testpass123',
            display_name='Read Only User',
            is_skater=True,
        )
        self.readonly_user.tenants.add(self.tenant_home)
        self.readonly_user.current_tenant = self.tenant_home
        self.readonly_user.save(update_fields=['current_tenant'])

        self.client.force_authenticate(user=self.user)

    def set_token_for(self, user):
        self.client.force_authenticate(user=user)


class CourseAPITest(CoursesAPITestCase):
    def test_list_courses_filtered_by_current_tenant(self):
        home = Course.objects.create(display_name='Home Course', category=SkillCategory.SKATE)
        home.tenants.add(self.tenant_home)
        away = Course.objects.create(display_name='Away Course', category=SkillCategory.SKATE)
        away.tenants.add(self.tenant_away)

        response = self.client.get('/api/courses/courses/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([item['displayName'] for item in response.data], ['Home Course'])

    def test_create_course_defaults_to_current_tenant(self):
        payload = {
            'displayName': 'New Course',
            'description': 'desc',
            'category': SkillCategory.THEORY,
            'isContactSafe': True,
            'isActive': True,
        }
        response = self.client.post('/api/courses/courses/', payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        created = Course.objects.get(id=response.data['id'])
        self.assertEqual(set(created.tenants.values_list('id', flat=True)), {self.tenant_home.id})

    def test_create_course_with_tenant_ids(self):
        payload = {
            'displayName': 'Shared Course',
            'description': 'desc',
            'category': SkillCategory.THEORY,
            'isContactSafe': True,
            'isActive': True,
            'tenantIds': [self.tenant_home.id, self.tenant_away.id],
        }
        response = self.client.post('/api/courses/courses/', payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(set(response.data['tenantIds']), {self.tenant_home.id, self.tenant_away.id})

    def test_non_admin_cannot_assign_unowned_tenant(self):
        payload = {
            'displayName': 'Invalid Share',
            'description': 'desc',
            'category': SkillCategory.THEORY,
            'isContactSafe': True,
            'isActive': True,
            'tenantIds': [self.tenant_other.id],
        }
        response = self.client.post('/api/courses/courses/', payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('tenantIds', response.data)

    def test_write_denied_without_current_tenant(self):
        self.user.current_tenant = None
        self.user.save(update_fields=['current_tenant'])

        payload = {
            'displayName': 'No Tenant Context',
            'category': SkillCategory.SKATE,
            'isContactSafe': True,
            'isActive': True,
        }
        response = self.client.post('/api/courses/courses/', payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_deprecated_skills_endpoint_returns_gone(self):
        response = self.client.get('/api/courses/skills/')
        self.assertEqual(response.status_code, status.HTTP_410_GONE)


class CourseSkillAPITest(CoursesAPITestCase):
    def setUp(self):
        super().setUp()
        self.course_home = Course.objects.create(display_name='Course Home', category=SkillCategory.SKATE)
        self.course_home.tenants.add(self.tenant_home)
        self.course_away = Course.objects.create(display_name='Course Away', category=SkillCategory.SKATE)
        self.course_away.tenants.add(self.tenant_away)

    def test_course_skills_follow_course_tenant(self):
        CourseSkill.objects.create(course=self.course_home, display_name='A', category=SkillCategory.SKATE)
        CourseSkill.objects.create(course=self.course_away, display_name='B', category=SkillCategory.SKATE)

        response = self.client.get('/api/courses/course-skills/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([item['displayName'] for item in response.data], ['A'])

    def test_cannot_create_course_skill_for_other_tenant_course(self):
        payload = {
            'courseId': self.course_away.id,
            'displayName': 'Forbidden Skill',
            'description': '',
            'category': SkillCategory.SKATE,
            'subCategory': '',
            'isActive': True,
        }
        response = self.client.post('/api/courses/course-skills/', payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)


class CourseParticipantAndSkillUserAPITest(CoursesAPITestCase):
    def setUp(self):
        super().setUp()
        self.course_home = Course.objects.create(display_name='Course Home', category=SkillCategory.SKATE)
        self.course_home.tenants.add(self.tenant_home)
        self.course_away = Course.objects.create(display_name='Course Away', category=SkillCategory.SKATE)
        self.course_away.tenants.add(self.tenant_away)
        self.skill_home = CourseSkill.objects.create(course=self.course_home, display_name='Skill Home', category=SkillCategory.SKATE)
        self.skill_away = CourseSkill.objects.create(course=self.course_away, display_name='Skill Away', category=SkillCategory.SKATE)

    def test_course_participants_follow_course_tenant(self):
        CourseParticipant.objects.create(course=self.course_home, user=self.user)
        CourseParticipant.objects.create(course=self.course_away, user=self.user)

        response = self.client.get('/api/courses/course-participants/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]['courseId'], self.course_home.id)

    def test_skill_users_follow_course_skill_tenant(self):
        CourseSkillUser.objects.create(user=self.user, course_skill=self.skill_home, self_score=50)
        CourseSkillUser.objects.create(user=self.user, course_skill=self.skill_away, self_score=60)

        response = self.client.get('/api/courses/skill-users/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]['courseSkillId'], self.skill_home.id)

    def test_create_skill_user_uses_course_skill_id(self):
        payload = {
            'userId': self.readonly_user.id,
            'courseSkillId': self.skill_home.id,
            'selfScore': 42,
        }
        response = self.client.post('/api/courses/skill-users/', payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['courseSkillId'], self.skill_home.id)


class SelfEnrollmentAPITest(CoursesAPITestCase):
    """Skaters enroll only themselves, only in courses open to them; managers set status."""

    def setUp(self):
        super().setUp()
        self.course = Course.objects.create(display_name='Open Course', category=SkillCategory.SKATE)
        self.course.tenants.add(self.tenant_home)
        self.peer = User.objects.create_user(username='peer', is_skater=True)
        self.peer.tenants.add(self.tenant_home)
        self.set_token_for(self.readonly_user)

    def enroll(self, user, course=None, **extra):
        return self.client.post('/api/courses/course-participants/', {
            'courseId': (course or self.course).id, 'userId': user.id, **extra}, format='json')

    def test_skater_enrolls_self_as_plain_enrollment(self):
        response = self.enroll(self.readonly_user, status='PASSED', isActive=False)
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        cp = CourseParticipant.objects.get(id=response.data['id'])
        self.assertEqual((cp.user_id, cp.status, cp.is_active), (self.readonly_user.id, 'ENROLLED', True))

    def test_skater_cannot_enroll_someone_else(self):
        self.assertEqual(self.enroll(self.peer).status_code, status.HTTP_403_FORBIDDEN)

    def test_skater_cannot_join_inactive_or_contact_course_when_contact_safe(self):
        inactive = Course.objects.create(display_name='Closed', category=SkillCategory.SKATE, is_active=False)
        inactive.tenants.add(self.tenant_home)
        self.assertEqual(self.enroll(self.readonly_user, inactive).status_code, status.HTTP_400_BAD_REQUEST)
        self.readonly_user.is_contact_safe = True
        self.readonly_user.save()
        self.assertIn(self.enroll(self.readonly_user).status_code,
                      (status.HTTP_400_BAD_REQUEST, status.HTTP_404_NOT_FOUND))

    def test_skater_cannot_change_status(self):
        cp = CourseParticipant.objects.create(course=self.course, user=self.readonly_user)
        response = self.client.put(f'/api/courses/course-participants/?id={cp.id}', {'status': 'PASSED'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_manager_sets_status_but_only_for_tenant_members(self):
        self.set_token_for(self.user)
        outsider = User.objects.create_user(username='outsider', is_skater=True)
        self.assertEqual(self.enroll(outsider).status_code, status.HTTP_400_BAD_REQUEST)
        response = self.enroll(self.peer, status='PASSED')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['status'], 'PASSED')


# =============================================================================
# Permitted actions (which edit/delete buttons the frontend shows)
# =============================================================================

class CoursesActionsTest(ActionsAPITestCase):
    def setUp(self):
        super().setUp()
        self.course = Course.objects.create(display_name='Course', category=SkillCategory.SKATE)
        self.course.tenants.add(self.home)
        self.course_skill = CourseSkill.objects.create(course=self.course, display_name='Skill')
        self.participant = CourseParticipant.objects.create(course=self.course, user=self.skater)
        self.skill_user = CourseSkillUser.objects.create(course_skill=self.course_skill, user=self.skater)

    def assertManagedActions(self, url, record_id):
        """Edit for course managers; delete only when the record is in their active league."""
        self.assertActions(url, {
            self.admin: ['edit'], self.trainer: ['edit'], self.outsider: ['edit'],
            self.skater: [],
            self.bench: status.HTTP_403_FORBIDDEN, self.no_role: status.HTTP_403_FORBIDDEN,
            None: status.HTTP_401_UNAUTHORIZED,
        })
        self.assertActions(f'{url}?id={record_id}', {
            self.admin: ['edit', 'delete'], self.trainer: ['edit', 'delete'], self.outsider: ['edit'],
            self.skater: [],
            self.bench: status.HTTP_403_FORBIDDEN, self.no_role: status.HTTP_403_FORBIDDEN,
            None: status.HTTP_401_UNAUTHORIZED,
        })
        self.assertActions(f'{url}?id=999999', {self.trainer: ['edit']})

    def test_course_actions(self):
        self.assertManagedActions('/api/courses/courses/actions/', self.course.id)

    def test_course_skill_actions(self):
        self.assertManagedActions('/api/courses/course-skills/actions/', self.course_skill.id)

    def test_course_participant_actions(self):
        self.assertManagedActions('/api/courses/course-participants/actions/', self.participant.id)

    def test_skill_user_actions(self):
        url = '/api/courses/skill-users/actions/'
        self.assertActions(url, {
            self.admin: ['read', 'edit'], self.trainer: ['read', 'edit'], self.outsider: ['read', 'edit'],
            self.skater: ['read'],
            self.bench: status.HTTP_403_FORBIDDEN, self.no_role: status.HTTP_403_FORBIDDEN,
            None: status.HTTP_401_UNAUTHORIZED,
        })
        self.assertActions(f'{url}?id={self.skill_user.id}', {
            self.admin: ['read', 'edit', 'delete'], self.trainer: ['read', 'edit', 'delete'],
            self.outsider: ['read', 'edit'], self.skater: ['read'],
            self.bench: status.HTTP_403_FORBIDDEN, self.no_role: status.HTTP_403_FORBIDDEN,
            None: status.HTTP_401_UNAUTHORIZED,
        })
        self.assertActions(f'{url}?id=999999', {self.trainer: ['read', 'edit']})

    def test_deprecated_skill_actions_are_gone(self):
        self.assertActions('/api/courses/skills/actions/', {
            self.admin: status.HTTP_410_GONE, self.trainer: status.HTTP_410_GONE,
            self.skater: status.HTTP_410_GONE, self.no_role: status.HTTP_410_GONE,
            None: status.HTTP_401_UNAUTHORIZED,
        })
