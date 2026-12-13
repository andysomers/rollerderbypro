"""Tests for courses module with tenant-aware access."""
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from apps.users.models import Tenant, User
from apps.users.testing import ActionsAPITestCase

from .models import Course, CourseParticipant, CourseSkill, CourseSkillUser, SkillCategory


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

        self.bench_user = User.objects.create_user(
            username='bench', password='testpass123', display_name='Bench', is_bench=True)
        self.bench_user.tenants.add(self.tenant_home)
        self.bench_user.current_tenant = self.tenant_home
        self.bench_user.save(update_fields=['current_tenant'])

        self.no_role_user = User.objects.create_user(
            username='norole', password='testpass123', display_name='No Role')
        self.no_role_user.tenants.add(self.tenant_home)
        self.no_role_user.current_tenant = self.tenant_home
        self.no_role_user.save(update_fields=['current_tenant'])

        self.client.force_authenticate(user=self.user)

    def set_token_for(self, user):
        self.client.force_authenticate(user=user)


class CourseAPITest(CoursesAPITestCase):
    def make_course(self, name, tenant=None, **fields):
        fields.setdefault('category', SkillCategory.SKATE)
        course = Course.objects.create(display_name=name, **fields)
        course.tenants.add(tenant or self.tenant_home)
        return course

    def valid_payload(self, **extra):
        return {
            'displayName': 'New Course',
            'description': 'desc',
            'category': SkillCategory.THEORY,
            'isContactSafe': True,
            'isActive': True,
            **extra,
        }

    def test_list_courses_filtered_by_current_tenant(self):
        self.make_course('Home Course')
        self.make_course('Away Course', self.tenant_away)

        response = self.client.get('/api/courses/courses/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([item['displayName'] for item in response.data], ['Home Course'])

    def test_list_courses_filtered_by_category(self):
        self.make_course('Skating', category=SkillCategory.SKATE)
        self.make_course('Rules', category=SkillCategory.THEORY)

        response = self.client.get('/api/courses/courses/?category=THEORY')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([item['displayName'] for item in response.data], ['Rules'])

    def test_get_course_by_id_returns_it(self):
        course = self.make_course('Home Course')
        response = self.client.get(f'/api/courses/courses/?id={course.id}')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['id'], course.id)
        self.assertEqual(response.data['displayName'], 'Home Course')

    def test_get_course_of_other_tenant_by_id_is_not_found(self):
        away = self.make_course('Away Course', self.tenant_away)
        response = self.client.get(f'/api/courses/courses/?id={away.id}')
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_list_courses_denied_for_bench_and_user_without_role(self):
        self.make_course('Home Course')
        for user in (self.bench_user, self.no_role_user):
            with self.subTest(user=user.username):
                self.set_token_for(user)
                response = self.client.get('/api/courses/courses/')
                self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_list_courses_requires_authentication(self):
        self.make_course('Home Course')
        response = APIClient().get('/api/courses/courses/')
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_contact_safe_user_sees_only_contact_safe_courses(self):
        self.make_course('Safe', is_contact_safe=True)
        unsafe = self.make_course('Contact', is_contact_safe=False)
        self.readonly_user.is_contact_safe = True
        self.readonly_user.save()
        self.set_token_for(self.readonly_user)

        listed = self.client.get('/api/courses/courses/')
        self.assertEqual(listed.status_code, status.HTTP_200_OK)
        self.assertEqual([item['displayName'] for item in listed.data], ['Safe'])
        single = self.client.get(f'/api/courses/courses/?id={unsafe.id}')
        self.assertEqual(single.status_code, status.HTTP_404_NOT_FOUND)

    def test_regular_skater_sees_contact_and_safe_courses(self):
        self.make_course('Safe', is_contact_safe=True)
        unsafe = self.make_course('Contact', is_contact_safe=False)
        self.set_token_for(self.readonly_user)

        listed = self.client.get('/api/courses/courses/')
        self.assertEqual(sorted(item['displayName'] for item in listed.data), ['Contact', 'Safe'])
        single = self.client.get(f'/api/courses/courses/?id={unsafe.id}')
        self.assertEqual(single.status_code, status.HTTP_200_OK)
        self.assertEqual(single.data['displayName'], 'Contact')

    def test_create_course_defaults_to_current_tenant(self):
        response = self.client.post('/api/courses/courses/', self.valid_payload(), format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['displayName'], 'New Course')
        self.assertEqual(response.data['category'], SkillCategory.THEORY)
        self.assertEqual(response.data['tenantIds'], [self.tenant_home.id])
        created = Course.objects.get(id=response.data['id'])
        self.assertEqual(set(created.tenants.values_list('id', flat=True)), {self.tenant_home.id})

    def test_create_course_with_tenant_ids(self):
        payload = self.valid_payload(displayName='Shared Course', tenantIds=[self.tenant_home.id, self.tenant_away.id])
        response = self.client.post('/api/courses/courses/', payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['displayName'], 'Shared Course')
        self.assertEqual(set(response.data['tenantIds']), {self.tenant_home.id, self.tenant_away.id})
        created = Course.objects.get(id=response.data['id'])
        self.assertEqual(
            set(created.tenants.values_list('id', flat=True)),
            {self.tenant_home.id, self.tenant_away.id},
        )

    def test_non_admin_cannot_assign_unowned_tenant(self):
        payload = self.valid_payload(displayName='Invalid Share', tenantIds=[self.tenant_other.id])
        response = self.client.post('/api/courses/courses/', payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(response.data['tenantIds'], 'You can only assign tenants you belong to')
        self.assertEqual(Course.objects.count(), 0)

    def test_create_course_rejects_invalid_tenant_ids(self):
        cases = {
            'not a list': (self.tenant_home.id, 'tenantIds must be a list of ids'),
            'empty list': ([], 'At least one tenant must be provided'),
            'non-integer id': (['abc'], 'tenantIds must contain valid tenant ids'),
            'unknown tenant': ([999999], 'One or more tenant ids are invalid'),
        }
        for name, (tenant_ids, message) in cases.items():
            with self.subTest(case=name):
                response = self.client.post(
                    '/api/courses/courses/', self.valid_payload(tenantIds=tenant_ids), format='json')
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertEqual(response.data['tenantIds'], message)
                self.assertEqual(Course.objects.count(), 0)

    def test_create_course_requires_valid_category(self):
        missing = self.valid_payload()
        del missing['category']
        for name, payload in {'missing': missing, 'unknown': self.valid_payload(category='BOGUS')}.items():
            with self.subTest(case=name):
                response = self.client.post('/api/courses/courses/', payload, format='json')
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn('category', response.data)
                self.assertEqual(Course.objects.count(), 0)

    def test_skater_cannot_create_course(self):
        self.set_token_for(self.readonly_user)
        response = self.client.post('/api/courses/courses/', self.valid_payload(), format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(Course.objects.count(), 0)

    def test_write_denied_without_current_tenant(self):
        self.user.current_tenant = None
        self.user.save(update_fields=['current_tenant'])

        response = self.client.post(
            '/api/courses/courses/', self.valid_payload(displayName='No Tenant Context'), format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(Course.objects.count(), 0)

    def test_deprecated_skills_endpoint_returns_gone_for_every_method(self):
        for method in ('get', 'post', 'put', 'delete'):
            with self.subTest(method=method):
                response = getattr(self.client, method)('/api/courses/skills/')
                self.assertEqual(response.status_code, status.HTTP_410_GONE)


class CourseSkillAPITest(CoursesAPITestCase):
    def setUp(self):
        super().setUp()
        self.course_home = Course.objects.create(display_name='Course Home', category=SkillCategory.SKATE)
        self.course_home.tenants.add(self.tenant_home)
        self.course_away = Course.objects.create(display_name='Course Away', category=SkillCategory.SKATE)
        self.course_away.tenants.add(self.tenant_away)

    def skill_payload(self, course, **extra):
        return {
            'courseId': course.id,
            'displayName': 'New Skill',
            'description': '',
            'category': SkillCategory.SKATE,
            'subCategory': '',
            'isActive': True,
            **extra,
        }

    def test_course_skills_follow_course_tenant(self):
        CourseSkill.objects.create(course=self.course_home, display_name='A', category=SkillCategory.SKATE)
        CourseSkill.objects.create(course=self.course_away, display_name='B', category=SkillCategory.SKATE)

        response = self.client.get('/api/courses/course-skills/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([item['displayName'] for item in response.data], ['A'])

    def test_get_course_skill_by_id_is_tenant_scoped(self):
        home = CourseSkill.objects.create(course=self.course_home, display_name='A', category=SkillCategory.SKATE)
        away = CourseSkill.objects.create(course=self.course_away, display_name='B', category=SkillCategory.SKATE)

        found = self.client.get(f'/api/courses/course-skills/?id={home.id}')
        self.assertEqual(found.status_code, status.HTTP_200_OK)
        self.assertEqual(found.data['displayName'], 'A')
        other = self.client.get(f'/api/courses/course-skills/?id={away.id}')
        self.assertEqual(other.status_code, status.HTTP_404_NOT_FOUND)

    def test_create_course_skill_in_own_tenant_course(self):
        response = self.client.post('/api/courses/course-skills/', self.skill_payload(self.course_home), format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['courseId'], self.course_home.id)
        self.assertEqual(response.data['displayName'], 'New Skill')
        self.assertEqual(CourseSkill.objects.get(id=response.data['id']).course_id, self.course_home.id)

    def test_cannot_create_course_skill_for_other_tenant_course(self):
        response = self.client.post(
            '/api/courses/course-skills/',
            self.skill_payload(self.course_away, displayName='Forbidden Skill'),
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(CourseSkill.objects.count(), 0)

    def test_skater_cannot_create_course_skill(self):
        self.set_token_for(self.readonly_user)
        response = self.client.post('/api/courses/course-skills/', self.skill_payload(self.course_home), format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(CourseSkill.objects.count(), 0)


class CourseParticipantAndSkillUserAPITest(CoursesAPITestCase):
    def setUp(self):
        super().setUp()
        self.course_home = Course.objects.create(display_name='Course Home', category=SkillCategory.SKATE)
        self.course_home.tenants.add(self.tenant_home)
        self.course_away = Course.objects.create(display_name='Course Away', category=SkillCategory.SKATE)
        self.course_away.tenants.add(self.tenant_away)
        self.skill_home = CourseSkill.objects.create(course=self.course_home, display_name='Skill Home', category=SkillCategory.SKATE)
        self.skill_away = CourseSkill.objects.create(course=self.course_away, display_name='Skill Away', category=SkillCategory.SKATE)

    def post_score(self, user, skill, score):
        return self.client.post('/api/courses/skill-users/', {
            'userId': user.id, 'courseSkillId': skill.id, 'selfScore': score}, format='json')

    def test_course_participants_follow_course_tenant(self):
        CourseParticipant.objects.create(course=self.course_home, user=self.user)
        CourseParticipant.objects.create(course=self.course_away, user=self.user)

        response = self.client.get('/api/courses/course-participants/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]['courseId'], self.course_home.id)

    def test_get_participant_by_id_is_tenant_scoped(self):
        home = CourseParticipant.objects.create(course=self.course_home, user=self.user)
        away = CourseParticipant.objects.create(course=self.course_away, user=self.user)

        found = self.client.get(f'/api/courses/course-participants/?id={home.id}')
        self.assertEqual(found.status_code, status.HTTP_200_OK)
        self.assertEqual(found.data['courseId'], self.course_home.id)
        other = self.client.get(f'/api/courses/course-participants/?id={away.id}')
        self.assertEqual(other.status_code, status.HTTP_404_NOT_FOUND)

    def test_skill_users_follow_course_skill_tenant(self):
        CourseSkillUser.objects.create(user=self.user, course_skill=self.skill_home, self_score=50)
        CourseSkillUser.objects.create(user=self.user, course_skill=self.skill_away, self_score=60)

        response = self.client.get('/api/courses/skill-users/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]['courseSkillId'], self.skill_home.id)

    def test_get_skill_user_by_id_is_tenant_scoped(self):
        home = CourseSkillUser.objects.create(user=self.user, course_skill=self.skill_home, self_score=50)
        away = CourseSkillUser.objects.create(user=self.user, course_skill=self.skill_away, self_score=60)

        found = self.client.get(f'/api/courses/skill-users/?id={home.id}')
        self.assertEqual(found.status_code, status.HTTP_200_OK)
        self.assertEqual(found.data['selfScore'], 50)
        other = self.client.get(f'/api/courses/skill-users/?id={away.id}')
        self.assertEqual(other.status_code, status.HTTP_404_NOT_FOUND)

    def test_create_skill_user_uses_course_skill_id(self):
        response = self.post_score(self.readonly_user, self.skill_home, 42)
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['courseSkillId'], self.skill_home.id)
        self.assertEqual(response.data['selfScore'], 42)
        stored = CourseSkillUser.objects.get(user=self.readonly_user, course_skill=self.skill_home)
        self.assertEqual(stored.self_score, 42)

    def test_skater_cannot_write_skill_scores(self):
        self.set_token_for(self.readonly_user)
        response = self.post_score(self.readonly_user, self.skill_home, 42)
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(CourseSkillUser.objects.count(), 0)

    def test_cannot_create_skill_user_for_other_tenant_skill(self):
        response = self.post_score(self.readonly_user, self.skill_away, 42)
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(CourseSkillUser.objects.count(), 0)

    def test_duplicate_skill_user_is_refused(self):
        CourseSkillUser.objects.create(user=self.readonly_user, course_skill=self.skill_home, self_score=10)
        response = self.post_score(self.readonly_user, self.skill_home, 90)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(CourseSkillUser.objects.count(), 1)
        self.assertEqual(CourseSkillUser.objects.get().self_score, 10)

    def test_self_score_accepts_boundaries_0_and_100(self):
        for score in (0, 100):
            with self.subTest(score=score):
                skill = CourseSkill.objects.create(
                    course=self.course_home, display_name=f'Bound {score}', category=SkillCategory.SKATE)
                response = self.post_score(self.readonly_user, skill, score)
                self.assertEqual(response.status_code, status.HTTP_201_CREATED)
                stored = CourseSkillUser.objects.get(user=self.readonly_user, course_skill=skill)
                self.assertEqual(stored.self_score, score)

    def test_self_score_outside_0_to_100_is_refused(self):
        for score in (-1, 101):
            with self.subTest(score=score):
                skill = CourseSkill.objects.create(
                    course=self.course_home, display_name=f'Out {score}', category=SkillCategory.SKATE)
                response = self.post_score(self.readonly_user, skill, score)
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn('selfScore', response.data)
                self.assertFalse(CourseSkillUser.objects.filter(course_skill=skill).exists())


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

    def test_enrolling_twice_is_refused(self):
        self.assertEqual(self.enroll(self.readonly_user).status_code, status.HTTP_201_CREATED)
        response = self.enroll(self.readonly_user)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(
            CourseParticipant.objects.filter(course=self.course, user=self.readonly_user).count(), 1)

    def test_skater_cannot_enroll_someone_else(self):
        self.assertEqual(self.enroll(self.peer).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(CourseParticipant.objects.count(), 0)

    def test_skater_cannot_join_inactive_course(self):
        inactive = Course.objects.create(display_name='Closed', category=SkillCategory.SKATE, is_active=False)
        inactive.tenants.add(self.tenant_home)
        response = self.enroll(self.readonly_user, inactive)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('courseId', response.data)
        self.assertEqual(CourseParticipant.objects.count(), 0)

    def test_contact_safe_skater_cannot_join_contact_course(self):
        self.readonly_user.is_contact_safe = True
        self.readonly_user.save()
        self.assertFalse(self.course.is_contact_safe)
        response = self.enroll(self.readonly_user)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('courseId', response.data)
        self.assertEqual(CourseParticipant.objects.count(), 0)

    def test_skater_cannot_change_status(self):
        cp = CourseParticipant.objects.create(course=self.course, user=self.readonly_user)
        response = self.client.put(f'/api/courses/course-participants/?id={cp.id}', {'status': 'PASSED'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        cp.refresh_from_db()
        self.assertEqual(cp.status, 'ENROLLED')

    def test_manager_cannot_enroll_user_outside_the_tenant(self):
        self.set_token_for(self.user)
        outsider = User.objects.create_user(username='outsider', is_skater=True)
        response = self.enroll(outsider)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('userId', response.data)
        self.assertFalse(CourseParticipant.objects.filter(user=outsider).exists())

    def test_manager_enrolls_tenant_member_with_status(self):
        self.set_token_for(self.user)
        response = self.enroll(self.peer, status='PASSED')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['status'], 'PASSED')
        cp = CourseParticipant.objects.get(course=self.course, user=self.peer)
        self.assertEqual(cp.status, 'PASSED')

    def test_manager_sets_status_of_existing_participant(self):
        cp = CourseParticipant.objects.create(course=self.course, user=self.peer)
        self.set_token_for(self.user)
        response = self.client.put(f'/api/courses/course-participants/?id={cp.id}', {'status': 'PASSED'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        cp.refresh_from_db()
        self.assertEqual(cp.status, 'PASSED')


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
