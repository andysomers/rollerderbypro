"""Tests for course write endpoints (update, delete), reads by id/filter and enum endpoints."""
from rest_framework import status
from rest_framework.test import APIClient

from apps.users.models import User
from apps.users.testing import make_user

from .models import (
    Course,
    CourseParticipant,
    CourseSkill,
    CourseSkillUser,
    CourseStatus,
    CourseTenant,
    SkillCategory,
)
from .tests import CoursesAPITestCase


class WriteTestCase(CoursesAPITestCase):
    """Shared builders. The trainer (self.user) is active in Home League and also a member of Away League."""

    def make_course(self, name, *tenants, **fields):
        fields.setdefault('category', SkillCategory.SKATE)
        course = Course.objects.create(display_name=name, **fields)
        for tenant in tenants or (self.tenant_home,):
            CourseTenant.objects.create(course=course, tenant=tenant)
        return course

    def make_skill(self, course, name, **fields):
        return CourseSkill.objects.create(course=course, display_name=name, **fields)

    def make_member(self, username, tenant=None, **roles):
        return make_user(username, tenant or self.tenant_home, **roles)

    def trainer_without_tenant(self):
        self.user.current_tenant = None
        self.user.save(update_fields=['current_tenant'])


# =============================================================================
# 1. Course update and delete
# =============================================================================

class CourseUpdateDeleteTests(WriteTestCase):
    url = '/api/courses/courses/'

    def test_update_changes_fields_in_response_and_database(self):
        course = self.make_course('Old Name', description='old', category=SkillCategory.SKATE)

        response = self.client.put(
            f'{self.url}?id={course.id}',
            {'displayName': 'New Name', 'description': 'fresh', 'category': SkillCategory.THEORY,
             'isContactSafe': True, 'isActive': False},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['displayName'], 'New Name')
        self.assertEqual(response.data['category'], SkillCategory.THEORY)
        self.assertFalse(response.data['isActive'])
        course.refresh_from_db()
        self.assertEqual(
            (course.display_name, course.description, course.category, course.is_contact_safe, course.is_active),
            ('New Name', 'fresh', SkillCategory.THEORY, True, False),
        )

    def test_update_is_partial_and_keeps_other_fields(self):
        course = self.make_course('Keep', description='stay', category=SkillCategory.CONTACT)

        response = self.client.put(f'{self.url}?id={course.id}', {'description': 'changed'}, format='json')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        course.refresh_from_db()
        self.assertEqual((course.display_name, course.description, course.category),
                         ('Keep', 'changed', SkillCategory.CONTACT))

    def test_update_with_tenant_ids_replaces_the_course_tenants(self):
        course = self.make_course('Shared', self.tenant_home, self.tenant_away)

        response = self.client.put(
            f'{self.url}?id={course.id}',
            {'tenantIds': [self.tenant_home.id]},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['tenantIds'], [self.tenant_home.id])
        self.assertEqual(list(course.tenants.values_list('id', flat=True)), [self.tenant_home.id])

    def test_update_with_invalid_tenant_ids_is_rejected_and_nothing_changes(self):
        course = self.make_course('Stay', self.tenant_home)
        cases = {
            'empty list': [],
            'not a list': 'abc',
            'non numeric entry': ['x'],
            'unknown tenant': [999999],
            'tenant the trainer is not a member of': [self.tenant_other.id],
        }
        for label, tenant_ids in cases.items():
            with self.subTest(label):
                response = self.client.put(
                    f'{self.url}?id={course.id}',
                    {'displayName': 'Hacked', 'tenantIds': tenant_ids},
                    format='json',
                )
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn('tenantIds', response.data)
                course.refresh_from_db()
                self.assertEqual(course.display_name, 'Stay')
                self.assertEqual(list(course.tenants.values_list('id', flat=True)), [self.tenant_home.id])

    def test_update_with_invalid_field_is_rejected_with_field_error(self):
        course = self.make_course('Valid')

        response = self.client.put(f'{self.url}?id={course.id}', {'displayName': ''}, format='json')

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('displayName', response.data)
        course.refresh_from_db()
        self.assertEqual(course.display_name, 'Valid')

    def test_update_of_course_in_other_tenant_is_not_found_and_unchanged(self):
        away = self.make_course('Away Course', self.tenant_away)

        response = self.client.put(f'{self.url}?id={away.id}', {'displayName': 'Hijacked'}, format='json')

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        away.refresh_from_db()
        self.assertEqual(away.display_name, 'Away Course')

    def test_update_without_id_is_bad_request(self):
        response = self.client.put(self.url, {'displayName': 'x'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_update_denied_for_skater_and_bench_and_unchanged(self):
        course = self.make_course('Protected')
        for user in (self.readonly_user, self.bench_user, self.no_role_user):
            with self.subTest(user=user.username):
                self.set_token_for(user)
                response = self.client.put(f'{self.url}?id={course.id}', {'displayName': 'Nope'}, format='json')
                self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
                course.refresh_from_db()
                self.assertEqual(course.display_name, 'Protected')

    def test_update_without_current_tenant_is_forbidden_and_unchanged(self):
        course = self.make_course('Protected')
        self.trainer_without_tenant()

        response = self.client.put(f'{self.url}?id={course.id}', {'displayName': 'Nope'}, format='json')

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        course.refresh_from_db()
        self.assertEqual(course.display_name, 'Protected')

    def test_update_and_delete_require_authentication(self):
        course = self.make_course('Protected')
        anonymous = APIClient()

        self.assertEqual(anonymous.put(f'{self.url}?id={course.id}', {'displayName': 'x'}, format='json').status_code,
                         status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(anonymous.delete(f'{self.url}?id={course.id}').status_code, status.HTTP_401_UNAUTHORIZED)
        course.refresh_from_db()
        self.assertEqual(course.display_name, 'Protected')

    def test_delete_removes_course_and_cascades_to_skills_participants_and_progress(self):
        course = self.make_course('Doomed')
        skill = self.make_skill(course, 'Stops')
        member = self.make_member('member', is_skater=True)
        CourseParticipant.objects.create(course=course, user=member)
        CourseSkillUser.objects.create(user=member, course_skill=skill, trainer_score=50)
        survivor = self.make_course('Survivor')

        response = self.client.delete(f'{self.url}?id={course.id}')

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Course.objects.filter(id=course.id).exists())
        self.assertFalse(CourseSkill.objects.filter(course_id=course.id).exists())
        self.assertFalse(CourseParticipant.objects.filter(course_id=course.id).exists())
        self.assertEqual(CourseSkillUser.objects.count(), 0)
        self.assertTrue(Course.objects.filter(id=survivor.id).exists())
        self.assertTrue(User.objects.filter(id=member.id).exists())

    def test_delete_of_course_in_other_tenant_is_not_found_and_kept(self):
        away = self.make_course('Away Course', self.tenant_away)

        response = self.client.delete(f'{self.url}?id={away.id}')

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(Course.objects.filter(id=away.id).exists())

    def test_delete_without_id_is_bad_request(self):
        course = self.make_course('Kept')
        response = self.client.delete(self.url)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(Course.objects.filter(id=course.id).exists())

    def test_delete_denied_for_skater_and_bench_and_course_kept(self):
        course = self.make_course('Kept')
        for user in (self.readonly_user, self.bench_user):
            with self.subTest(user=user.username):
                self.set_token_for(user)
                response = self.client.delete(f'{self.url}?id={course.id}')
                self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
                self.assertTrue(Course.objects.filter(id=course.id).exists())

    def test_delete_without_current_tenant_is_forbidden_and_course_kept(self):
        course = self.make_course('Kept')
        self.trainer_without_tenant()

        response = self.client.delete(f'{self.url}?id={course.id}')

        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(Course.objects.filter(id=course.id).exists())


# =============================================================================
# 2. Course-skill update and delete
# =============================================================================

class CourseSkillUpdateDeleteTests(WriteTestCase):
    url = '/api/courses/course-skills/'

    def setUp(self):
        super().setUp()
        self.course = self.make_course('Home Course')
        self.skill = self.make_skill(self.course, 'Hockey Stop', description='old', category=SkillCategory.SKATE)

    def test_update_changes_fields_in_response_and_database(self):
        response = self.client.put(
            f'{self.url}?id={self.skill.id}',
            {'displayName': 'T-Stop', 'description': 'new', 'subCategory': 'Stopping', 'isActive': False},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['displayName'], 'T-Stop')
        self.assertEqual(response.data['courseId'], self.course.id)
        self.skill.refresh_from_db()
        self.assertEqual(
            (self.skill.display_name, self.skill.description, self.skill.sub_category, self.skill.is_active),
            ('T-Stop', 'new', 'Stopping', False),
        )

    def test_update_can_move_skill_to_another_visible_course(self):
        target = self.make_course('Second Course')

        response = self.client.put(f'{self.url}?id={self.skill.id}', {'courseId': target.id}, format='json')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.skill.refresh_from_db()
        self.assertEqual(self.skill.course_id, target.id)

    def test_update_to_course_of_other_tenant_is_not_found_and_unchanged(self):
        away_course = self.make_course('Away Course', self.tenant_away)

        response = self.client.put(f'{self.url}?id={self.skill.id}', {'courseId': away_course.id}, format='json')

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.skill.refresh_from_db()
        self.assertEqual(self.skill.course_id, self.course.id)

    def test_update_to_duplicate_name_in_same_course_is_rejected(self):
        self.make_skill(self.course, 'Plow Stop')

        response = self.client.put(f'{self.url}?id={self.skill.id}', {'displayName': 'Plow Stop'}, format='json')

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.skill.refresh_from_db()
        self.assertEqual(self.skill.display_name, 'Hockey Stop')

    def test_update_to_same_name_as_skill_in_other_course_is_allowed(self):
        other = self.make_course('Second Course')
        self.make_skill(other, 'Plow Stop')

        response = self.client.put(f'{self.url}?id={self.skill.id}', {'displayName': 'Plow Stop'}, format='json')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.skill.refresh_from_db()
        self.assertEqual(self.skill.display_name, 'Plow Stop')

    def test_update_of_skill_in_other_tenant_is_not_found_and_unchanged(self):
        away_skill = self.make_skill(self.make_course('Away Course', self.tenant_away), 'Away Skill')

        response = self.client.put(f'{self.url}?id={away_skill.id}', {'displayName': 'Hijacked'}, format='json')

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        away_skill.refresh_from_db()
        self.assertEqual(away_skill.display_name, 'Away Skill')

    def test_update_without_id_is_bad_request(self):
        response = self.client.put(self.url, {'displayName': 'x'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_update_denied_for_skater_and_bench_and_unauthenticated(self):
        for user in (self.readonly_user, self.bench_user):
            with self.subTest(user=user.username):
                self.set_token_for(user)
                response = self.client.put(f'{self.url}?id={self.skill.id}', {'displayName': 'Nope'}, format='json')
                self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        anonymous = APIClient().put(f'{self.url}?id={self.skill.id}', {'displayName': 'Nope'}, format='json')
        self.assertEqual(anonymous.status_code, status.HTTP_401_UNAUTHORIZED)
        self.skill.refresh_from_db()
        self.assertEqual(self.skill.display_name, 'Hockey Stop')

    def test_update_and_delete_without_current_tenant_are_forbidden(self):
        self.trainer_without_tenant()

        put = self.client.put(f'{self.url}?id={self.skill.id}', {'displayName': 'Nope'}, format='json')
        delete = self.client.delete(f'{self.url}?id={self.skill.id}')

        self.assertEqual(put.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(delete.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(CourseSkill.objects.filter(id=self.skill.id, display_name='Hockey Stop').exists())

    def test_delete_removes_skill_and_its_progress_only(self):
        member = self.make_member('member', is_skater=True)
        CourseSkillUser.objects.create(user=member, course_skill=self.skill, trainer_score=70)
        sibling = self.make_skill(self.course, 'Sibling')

        response = self.client.delete(f'{self.url}?id={self.skill.id}')

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(CourseSkill.objects.filter(id=self.skill.id).exists())
        self.assertEqual(CourseSkillUser.objects.count(), 0)
        self.assertTrue(CourseSkill.objects.filter(id=sibling.id).exists())
        self.assertTrue(Course.objects.filter(id=self.course.id).exists())

    def test_delete_of_skill_in_other_tenant_is_not_found_and_kept(self):
        away_skill = self.make_skill(self.make_course('Away Course', self.tenant_away), 'Away Skill')

        response = self.client.delete(f'{self.url}?id={away_skill.id}')

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(CourseSkill.objects.filter(id=away_skill.id).exists())

    def test_delete_without_id_is_bad_request(self):
        response = self.client.delete(self.url)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(CourseSkill.objects.filter(id=self.skill.id).exists())

    def test_delete_denied_for_skater_bench_and_unauthenticated(self):
        for user in (self.readonly_user, self.bench_user):
            with self.subTest(user=user.username):
                self.set_token_for(user)
                response = self.client.delete(f'{self.url}?id={self.skill.id}')
                self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(APIClient().delete(f'{self.url}?id={self.skill.id}').status_code,
                         status.HTTP_401_UNAUTHORIZED)
        self.assertTrue(CourseSkill.objects.filter(id=self.skill.id).exists())


# =============================================================================
# 3. Course-participant update and delete (manager)
# =============================================================================

class CourseParticipantUpdateDeleteTests(WriteTestCase):
    url = '/api/courses/course-participants/'

    def setUp(self):
        super().setUp()
        self.course = self.make_course('Home Course')
        self.member = self.make_member('member', is_skater=True)
        self.participant = CourseParticipant.objects.create(course=self.course, user=self.member)

    def test_manager_sets_status_passed(self):
        response = self.client.put(f'{self.url}?id={self.participant.id}', {'status': CourseStatus.PASSED},
                                   format='json')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['status'], CourseStatus.PASSED)
        self.assertEqual(response.data['userId'], self.member.id)
        self.participant.refresh_from_db()
        self.assertEqual(self.participant.status, CourseStatus.PASSED)
        self.assertTrue(self.participant.is_active)

    def test_manager_can_deactivate_participant(self):
        response = self.client.put(f'{self.url}?id={self.participant.id}', {'isActive': False}, format='json')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.participant.refresh_from_db()
        self.assertFalse(self.participant.is_active)
        self.assertEqual(self.participant.status, CourseStatus.ENROLLED)

    def test_invalid_status_is_rejected_and_unchanged(self):
        response = self.client.put(f'{self.url}?id={self.participant.id}', {'status': 'GRADUATED'}, format='json')

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('status', response.data)
        self.participant.refresh_from_db()
        self.assertEqual(self.participant.status, CourseStatus.ENROLLED)

    def test_moving_participant_to_user_outside_tenant_is_rejected_and_unchanged(self):
        stranger = self.make_member('stranger', self.tenant_away, is_skater=True)

        response = self.client.put(f'{self.url}?id={self.participant.id}', {'userId': stranger.id}, format='json')

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('userId', response.data)
        self.participant.refresh_from_db()
        self.assertEqual(self.participant.user_id, self.member.id)

    def test_moving_participant_to_course_of_other_tenant_is_not_found_and_unchanged(self):
        away_course = self.make_course('Away Course', self.tenant_away)

        response = self.client.put(f'{self.url}?id={self.participant.id}', {'courseId': away_course.id},
                                   format='json')

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.participant.refresh_from_db()
        self.assertEqual(self.participant.course_id, self.course.id)

    def test_update_of_participant_in_other_tenant_is_not_found_and_unchanged(self):
        away_course = self.make_course('Away Course', self.tenant_away)
        away_member = self.make_member('awaymember', self.tenant_away, is_skater=True)
        away_participant = CourseParticipant.objects.create(course=away_course, user=away_member)

        response = self.client.put(f'{self.url}?id={away_participant.id}', {'status': CourseStatus.PASSED},
                                   format='json')

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        away_participant.refresh_from_db()
        self.assertEqual(away_participant.status, CourseStatus.ENROLLED)

    def test_update_without_id_is_bad_request(self):
        response = self.client.put(self.url, {'status': CourseStatus.PASSED}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_update_denied_for_skater_bench_and_unauthenticated(self):
        for user in (self.member, self.readonly_user, self.bench_user):
            with self.subTest(user=user.username):
                self.set_token_for(user)
                response = self.client.put(f'{self.url}?id={self.participant.id}', {'status': CourseStatus.PASSED},
                                           format='json')
                self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        anonymous = APIClient().put(f'{self.url}?id={self.participant.id}', {'status': CourseStatus.PASSED},
                                    format='json')
        self.assertEqual(anonymous.status_code, status.HTTP_401_UNAUTHORIZED)
        self.participant.refresh_from_db()
        self.assertEqual(self.participant.status, CourseStatus.ENROLLED)

    def test_update_and_delete_without_current_tenant_are_forbidden(self):
        self.trainer_without_tenant()

        put = self.client.put(f'{self.url}?id={self.participant.id}', {'status': CourseStatus.PASSED}, format='json')
        delete = self.client.delete(f'{self.url}?id={self.participant.id}')

        self.assertEqual(put.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(delete.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(CourseParticipant.objects.filter(id=self.participant.id, status=CourseStatus.ENROLLED).exists())

    def test_manager_delete_removes_enrollment_only(self):
        response = self.client.delete(f'{self.url}?id={self.participant.id}')

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(CourseParticipant.objects.filter(id=self.participant.id).exists())
        self.assertTrue(Course.objects.filter(id=self.course.id).exists())
        self.assertTrue(User.objects.filter(id=self.member.id).exists())

    def test_skater_delete_is_forbidden_and_still_enrolled(self):
        for user in (self.member, self.bench_user):
            with self.subTest(user=user.username):
                self.set_token_for(user)
                response = self.client.delete(f'{self.url}?id={self.participant.id}')
                self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
                self.assertTrue(CourseParticipant.objects.filter(id=self.participant.id).exists())
        self.assertEqual(APIClient().delete(f'{self.url}?id={self.participant.id}').status_code,
                         status.HTTP_401_UNAUTHORIZED)

    def test_delete_of_participant_in_other_tenant_is_not_found_and_kept(self):
        away_course = self.make_course('Away Course', self.tenant_away)
        away_member = self.make_member('awaymember', self.tenant_away, is_skater=True)
        away_participant = CourseParticipant.objects.create(course=away_course, user=away_member)

        response = self.client.delete(f'{self.url}?id={away_participant.id}')

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(CourseParticipant.objects.filter(id=away_participant.id).exists())

    def test_delete_without_id_is_bad_request(self):
        response = self.client.delete(self.url)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(CourseParticipant.objects.filter(id=self.participant.id).exists())


# =============================================================================
# 4. Skill-user update and delete
# =============================================================================

class SkillUserUpdateDeleteTests(WriteTestCase):
    url = '/api/courses/skill-users/'

    def setUp(self):
        super().setUp()
        self.course = self.make_course('Home Course')
        self.skill = self.make_skill(self.course, 'Hockey Stop')
        self.member = self.make_member('member', is_skater=True)
        self.progress = CourseSkillUser.objects.create(
            user=self.member, course_skill=self.skill, self_score=40, trainer_score=None)

    def test_trainer_updates_trainer_score_and_feedback(self):
        response = self.client.put(
            f'{self.url}?id={self.progress.id}',
            {'trainerScore': 85, 'trainerFeedback': 'Solid'},
            format='json',
        )

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['trainerScore'], 85)
        self.assertEqual(response.data['selfScore'], 40)
        self.progress.refresh_from_db()
        self.assertEqual((self.progress.trainer_score, self.progress.trainer_feedback, self.progress.self_score),
                         (85, 'Solid', 40))

    def test_score_boundaries_zero_and_hundred_are_accepted(self):
        for score in (0, 100):
            with self.subTest(score=score):
                response = self.client.put(f'{self.url}?id={self.progress.id}', {'trainerScore': score},
                                           format='json')
                self.assertEqual(response.status_code, status.HTTP_200_OK)
                self.progress.refresh_from_db()
                self.assertEqual(self.progress.trainer_score, score)

    def test_out_of_range_scores_are_rejected_and_unchanged(self):
        self.progress.trainer_score = 60
        self.progress.save()
        for field, value in (('trainerScore', 101), ('trainerScore', -1), ('selfScore', 101), ('selfScore', -1)):
            with self.subTest(field=field, value=value):
                response = self.client.put(f'{self.url}?id={self.progress.id}', {field: value}, format='json')
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn(field, response.data)
                self.progress.refresh_from_db()
                self.assertEqual((self.progress.trainer_score, self.progress.self_score), (60, 40))

    def test_move_to_another_visible_skill(self):
        target = self.make_skill(self.course, 'Plow Stop')

        response = self.client.put(f'{self.url}?id={self.progress.id}', {'courseSkillId': target.id}, format='json')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.progress.refresh_from_db()
        self.assertEqual(self.progress.course_skill_id, target.id)

    def test_move_to_skill_of_other_tenant_is_not_found_and_unchanged(self):
        away_skill = self.make_skill(self.make_course('Away Course', self.tenant_away), 'Away Skill')

        response = self.client.put(f'{self.url}?id={self.progress.id}', {'courseSkillId': away_skill.id},
                                   format='json')

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.progress.refresh_from_db()
        self.assertEqual(self.progress.course_skill_id, self.skill.id)

    def test_create_for_user_outside_active_tenant_is_rejected(self):
        outsider = self.make_member('outsider', self.tenant_away, is_skater=True)

        response = self.client.post(
            self.url, {'userId': outsider.id, 'courseSkillId': self.skill.id}, format='json')

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('userId', response.data)
        self.assertFalse(CourseSkillUser.objects.filter(user=outsider).exists())

    def test_create_for_user_in_active_tenant_succeeds(self):
        other = self.make_member('other', is_skater=True)

        response = self.client.post(
            self.url, {'userId': other.id, 'courseSkillId': self.skill.id}, format='json')

        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertTrue(CourseSkillUser.objects.filter(user=other, course_skill=self.skill).exists())

    def test_move_to_user_outside_active_tenant_is_rejected_and_unchanged(self):
        outsider = self.make_member('outsider', self.tenant_away, is_skater=True)

        response = self.client.put(f'{self.url}?id={self.progress.id}', {'userId': outsider.id}, format='json')

        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('userId', response.data)
        self.progress.refresh_from_db()
        self.assertEqual(self.progress.user_id, self.member.id)

    def test_update_of_progress_in_other_tenant_is_not_found_and_unchanged(self):
        away_skill = self.make_skill(self.make_course('Away Course', self.tenant_away), 'Away Skill')
        away_member = self.make_member('awaymember', self.tenant_away, is_skater=True)
        away_progress = CourseSkillUser.objects.create(user=away_member, course_skill=away_skill, trainer_score=10)

        response = self.client.put(f'{self.url}?id={away_progress.id}', {'trainerScore': 99}, format='json')

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        away_progress.refresh_from_db()
        self.assertEqual(away_progress.trainer_score, 10)

    def test_update_without_id_is_bad_request(self):
        response = self.client.put(self.url, {'trainerScore': 50}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_skater_and_bench_cannot_update_or_delete_and_data_is_kept(self):
        for user in (self.member, self.bench_user):
            with self.subTest(user=user.username):
                self.set_token_for(user)
                put = self.client.put(f'{self.url}?id={self.progress.id}', {'trainerScore': 100}, format='json')
                delete = self.client.delete(f'{self.url}?id={self.progress.id}')
                self.assertEqual(put.status_code, status.HTTP_403_FORBIDDEN)
                self.assertEqual(delete.status_code, status.HTTP_403_FORBIDDEN)
        self.progress.refresh_from_db()
        self.assertIsNone(self.progress.trainer_score)

    def test_unauthenticated_cannot_update_or_delete(self):
        anonymous = APIClient()
        self.assertEqual(anonymous.put(f'{self.url}?id={self.progress.id}', {'trainerScore': 1},
                                       format='json').status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(anonymous.delete(f'{self.url}?id={self.progress.id}').status_code,
                         status.HTTP_401_UNAUTHORIZED)
        self.assertTrue(CourseSkillUser.objects.filter(id=self.progress.id, trainer_score=None).exists())

    def test_update_and_delete_without_current_tenant_are_forbidden(self):
        self.trainer_without_tenant()

        put = self.client.put(f'{self.url}?id={self.progress.id}', {'trainerScore': 50}, format='json')
        delete = self.client.delete(f'{self.url}?id={self.progress.id}')

        self.assertEqual(put.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(delete.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(CourseSkillUser.objects.filter(id=self.progress.id, trainer_score=None).exists())

    def test_delete_removes_progress_only(self):
        response = self.client.delete(f'{self.url}?id={self.progress.id}')

        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(CourseSkillUser.objects.filter(id=self.progress.id).exists())
        self.assertTrue(CourseSkill.objects.filter(id=self.skill.id).exists())
        self.assertTrue(User.objects.filter(id=self.member.id).exists())

    def test_delete_of_progress_in_other_tenant_is_not_found_and_kept(self):
        away_skill = self.make_skill(self.make_course('Away Course', self.tenant_away), 'Away Skill')
        away_member = self.make_member('awaymember', self.tenant_away, is_skater=True)
        away_progress = CourseSkillUser.objects.create(user=away_member, course_skill=away_skill)

        response = self.client.delete(f'{self.url}?id={away_progress.id}')

        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(CourseSkillUser.objects.filter(id=away_progress.id).exists())

    def test_delete_without_id_is_bad_request(self):
        response = self.client.delete(self.url)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertTrue(CourseSkillUser.objects.filter(id=self.progress.id).exists())


# =============================================================================
# 6. Reads by id and filters
# =============================================================================

class CourseSkillReadTests(WriteTestCase):
    url = '/api/courses/course-skills/'

    def setUp(self):
        super().setUp()
        self.course_a = self.make_course('Course A')
        self.course_b = self.make_course('Course B')
        self.away_course = self.make_course('Away Course', self.tenant_away)
        self.a1 = self.make_skill(self.course_a, 'A1', category=SkillCategory.SKATE)
        self.a2 = self.make_skill(self.course_a, 'A2')
        self.b1 = self.make_skill(self.course_b, 'B1')
        self.away_skill = self.make_skill(self.away_course, 'Away1')

    def test_get_by_id_returns_the_skill(self):
        response = self.client.get(f'{self.url}?id={self.a1.id}')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['id'], self.a1.id)
        self.assertEqual(response.data['displayName'], 'A1')
        self.assertEqual(response.data['courseId'], self.course_a.id)
        self.assertEqual(response.data['category'], SkillCategory.SKATE)

    def test_get_by_id_of_other_tenant_is_not_found(self):
        response = self.client.get(f'{self.url}?id={self.away_skill.id}')
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_list_returns_only_skills_of_the_current_tenant(self):
        response = self.client.get(self.url)
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertCountEqual([item['displayName'] for item in response.data], ['A1', 'A2', 'B1'])

    def test_course_filter_returns_exactly_that_courses_skills(self):
        response = self.client.get(f'{self.url}?courseId={self.course_a.id}')
        self.assertCountEqual([item['displayName'] for item in response.data], ['A1', 'A2'])

    def test_course_filter_for_other_tenant_course_returns_nothing(self):
        response = self.client.get(f'{self.url}?courseId={self.away_course.id}')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, [])

    def test_reads_denied_for_bench_and_unauthenticated(self):
        self.set_token_for(self.bench_user)
        self.assertEqual(self.client.get(self.url).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(APIClient().get(self.url).status_code, status.HTTP_401_UNAUTHORIZED)


class CourseParticipantReadTests(WriteTestCase):
    url = '/api/courses/course-participants/'

    def setUp(self):
        super().setUp()
        self.course_a = self.make_course('Course A')
        self.course_b = self.make_course('Course B')
        self.away_course = self.make_course('Away Course', self.tenant_away)
        self.ann = self.make_member('ann', is_skater=True)
        self.bob = self.make_member('bob', is_skater=True)
        self.ann_a = CourseParticipant.objects.create(course=self.course_a, user=self.ann)
        self.bob_a = CourseParticipant.objects.create(course=self.course_a, user=self.bob, status=CourseStatus.PASSED)
        self.ann_b = CourseParticipant.objects.create(course=self.course_b, user=self.ann)
        self.away_p = CourseParticipant.objects.create(course=self.away_course, user=self.ann)

    def ids(self, response):
        return sorted(item['id'] for item in response.data)

    def test_get_by_id_returns_the_participant(self):
        response = self.client.get(f'{self.url}?id={self.bob_a.id}')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['id'], self.bob_a.id)
        self.assertEqual(response.data['userId'], self.bob.id)
        self.assertEqual(response.data['courseId'], self.course_a.id)
        self.assertEqual(response.data['status'], CourseStatus.PASSED)

    def test_get_by_id_of_other_tenant_is_not_found(self):
        response = self.client.get(f'{self.url}?id={self.away_p.id}')
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_list_excludes_other_tenant(self):
        response = self.client.get(self.url)
        self.assertEqual(self.ids(response), sorted([self.ann_a.id, self.bob_a.id, self.ann_b.id]))

    def test_course_filter(self):
        response = self.client.get(f'{self.url}?courseId={self.course_a.id}')
        self.assertEqual(self.ids(response), sorted([self.ann_a.id, self.bob_a.id]))

    def test_user_filter_excludes_other_tenant_enrollments(self):
        response = self.client.get(f'{self.url}?userId={self.ann.id}')
        self.assertEqual(self.ids(response), sorted([self.ann_a.id, self.ann_b.id]))

    def test_course_and_user_filters_combine(self):
        response = self.client.get(f'{self.url}?courseId={self.course_b.id}&userId={self.ann.id}')
        self.assertEqual(self.ids(response), [self.ann_b.id])
        empty = self.client.get(f'{self.url}?courseId={self.course_b.id}&userId={self.bob.id}')
        self.assertEqual(empty.data, [])

    def test_reads_denied_for_bench_and_unauthenticated(self):
        self.set_token_for(self.bench_user)
        self.assertEqual(self.client.get(self.url).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(APIClient().get(self.url).status_code, status.HTTP_401_UNAUTHORIZED)


class SkillUserReadTests(WriteTestCase):
    url = '/api/courses/skill-users/'

    def setUp(self):
        super().setUp()
        course = self.make_course('Course A')
        away_course = self.make_course('Away Course', self.tenant_away)
        self.skill1 = self.make_skill(course, 'S1')
        self.skill2 = self.make_skill(course, 'S2')
        self.away_skill = self.make_skill(away_course, 'AwayS')
        self.ann = self.make_member('ann', is_skater=True)
        self.bob = self.make_member('bob', is_skater=True)
        self.ann_1 = CourseSkillUser.objects.create(user=self.ann, course_skill=self.skill1, self_score=10,
                                                    trainer_score=20, trainer_feedback='ok')
        self.ann_2 = CourseSkillUser.objects.create(user=self.ann, course_skill=self.skill2)
        self.bob_1 = CourseSkillUser.objects.create(user=self.bob, course_skill=self.skill1)
        self.away_su = CourseSkillUser.objects.create(user=self.ann, course_skill=self.away_skill)

    def ids(self, response):
        return sorted(item['id'] for item in response.data)

    def test_get_by_id_returns_the_progress(self):
        response = self.client.get(f'{self.url}?id={self.ann_1.id}')

        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['userId'], self.ann.id)
        self.assertEqual(response.data['courseSkillId'], self.skill1.id)
        self.assertEqual(response.data['selfScore'], 10)
        self.assertEqual(response.data['trainerScore'], 20)
        self.assertEqual(response.data['trainerFeedback'], 'ok')

    def test_get_by_id_of_other_tenant_is_not_found(self):
        response = self.client.get(f'{self.url}?id={self.away_su.id}')
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_list_excludes_other_tenant(self):
        response = self.client.get(self.url)
        self.assertEqual(self.ids(response), sorted([self.ann_1.id, self.ann_2.id, self.bob_1.id]))

    def test_user_filter(self):
        response = self.client.get(f'{self.url}?userId={self.ann.id}')
        self.assertEqual(self.ids(response), sorted([self.ann_1.id, self.ann_2.id]))

    def test_course_skill_filter(self):
        response = self.client.get(f'{self.url}?courseSkillId={self.skill1.id}')
        self.assertEqual(self.ids(response), sorted([self.ann_1.id, self.bob_1.id]))

    def test_user_and_skill_filters_combine(self):
        response = self.client.get(f'{self.url}?userId={self.bob.id}&courseSkillId={self.skill1.id}')
        self.assertEqual(self.ids(response), [self.bob_1.id])

    def test_skater_can_read_but_bench_cannot(self):
        self.set_token_for(self.readonly_user)
        self.assertEqual(self.client.get(self.url).status_code, status.HTTP_200_OK)
        self.set_token_for(self.bench_user)
        self.assertEqual(self.client.get(self.url).status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(APIClient().get(self.url).status_code, status.HTTP_401_UNAUTHORIZED)


# =============================================================================
# 7. Enum endpoints
# =============================================================================

class EnumEndpointTests(CoursesAPITestCase):
    def test_enum_endpoints_return_the_full_lists(self):
        expected = {
            '/api/courses/skill-category/': ['SKATE', 'CONTACT', 'THEORY'],
            '/api/courses/course-status/': ['ENROLLED', 'PASSED'],
            '/api/courses/skill-status/': ['OPEN', 'PARTIALLY', 'MASTERED'],
        }
        for url, values in expected.items():
            with self.subTest(url=url):
                response = self.client.get(url)
                self.assertEqual(response.status_code, status.HTTP_200_OK)
                self.assertEqual(response.data, values)

    def test_enum_endpoints_are_readable_by_any_signed_in_user(self):
        self.set_token_for(self.no_role_user)
        self.assertEqual(self.client.get('/api/courses/skill-category/').status_code, status.HTTP_200_OK)

    def test_enum_endpoints_require_authentication(self):
        for url in ('/api/courses/skill-category/', '/api/courses/course-status/', '/api/courses/skill-status/'):
            with self.subTest(url=url):
                self.assertEqual(APIClient().get(url).status_code, status.HTTP_401_UNAUTHORIZED)
