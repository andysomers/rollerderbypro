"""Tests for learning module with tenant-aware access."""
from django.test import TestCase
from rest_framework import status
from rest_framework.test import APITestCase

from apps.users.models import Tenant, User
from apps.users.testing import ActionsAPITestCase

from .models import Test, TestCategory, TestQuestion, TestSubmission, TestType


class TestModelTest(TestCase):
    def setUp(self):
        self.user = User.objects.create_user(username='owner', password='testpass123', display_name='Owner')

    def test_create_test(self):
        test = Test.objects.create(
            display_name='Test Quiz',
            category=TestCategory.RULES,
            test_type=TestType.TEST,
        )
        self.assertEqual(test.display_name, 'Test Quiz')


class LearningAPITestCase(APITestCase):
    def setUp(self):
        self.tenant_home, _ = Tenant.objects.get_or_create(name='Home League')
        self.tenant_away, _ = Tenant.objects.get_or_create(name='Away League', defaults={'description': 'Second league'})

        self.user = User.objects.create_user(
            username='trainer',
            password='testpass123',
            display_name='Trainer',
            is_trainer=True,
        )
        self.user.tenants.add(self.tenant_home, self.tenant_away)
        self.user.current_tenant = self.tenant_home
        self.user.save(update_fields=['current_tenant'])

        self.skater_user = User.objects.create_user(
            username='skater',
            password='testpass123',
            display_name='Skater',
            is_skater=True,
        )
        self.skater_user.tenants.add(self.tenant_home)
        self.skater_user.current_tenant = self.tenant_home
        self.skater_user.save(update_fields=['current_tenant'])

        self.client.force_authenticate(user=self.user)

    def set_token_for(self, user):
        self.client.force_authenticate(user=user)


class EnumAPITest(LearningAPITestCase):
    def test_test_categories(self):
        response = self.client.get('/api/learning/test-category/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertIn('ROOKIES', response.data)


class TestAPITest(LearningAPITestCase):
    def test_tests_are_filtered_by_current_tenant(self):
        home_test = Test.objects.create(display_name='Home Test', test_type=TestType.TEST)
        home_test.tenants.add(self.tenant_home)
        away_test = Test.objects.create(display_name='Away Test', test_type=TestType.TEST)
        away_test.tenants.add(self.tenant_away)

        response = self.client.get('/api/learning/tests/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([item['displayName'] for item in response.data], ['Home Test'])

    def test_create_test_defaults_to_current_tenant(self):
        payload = {
            'displayName': 'New Test',
            'description': 'A new test',
            'category': TestCategory.RULES,
            'type': TestType.TEST,
            'isStudySession': False,
            'isPublic': True,
        }
        response = self.client.post('/api/learning/tests/', payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        created = Test.objects.get(id=response.data['id'])
        self.assertEqual(set(created.tenants.values_list('id', flat=True)), {self.tenant_home.id})

    def test_skater_cannot_create_test(self):
        self.set_token_for(self.skater_user)
        payload = {
            'displayName': 'Not Allowed',
            'type': TestType.TEST,
            'isStudySession': False,
            'isPublic': True,
        }
        response = self.client.post('/api/learning/tests/', payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)


class TestQuestionAndSubmissionAPITest(LearningAPITestCase):
    def setUp(self):
        super().setUp()
        self.test_home = Test.objects.create(display_name='Home League', test_type=TestType.TEST)
        self.test_home.tenants.add(self.tenant_home)
        self.test_away = Test.objects.create(display_name='Away League', test_type=TestType.TEST)
        self.test_away.tenants.add(self.tenant_away)

    def test_questions_follow_test_tenant(self):
        TestQuestion.objects.create(test=self.test_home, question='Q1')
        TestQuestion.objects.create(test=self.test_away, question='Q2')

        response = self.client.get('/api/learning/test-questions/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]['question'], 'Q1')

    def test_submissions_follow_test_tenant(self):
        TestSubmission.objects.create(test=self.test_home, user=self.user, answers='[]')
        TestSubmission.objects.create(test=self.test_away, user=self.user, answers='[]')

        response = self.client.get('/api/learning/test-submissions/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]['testId'], self.test_home.id)
        self.assertEqual(response.data[0]['userDisplayName'], self.user.display_name)

    def test_write_denied_without_current_tenant(self):
        self.user.current_tenant = None
        self.user.save(update_fields=['current_tenant'])

        payload = {
            'displayName': 'No Tenant Context',
            'type': TestType.TEST,
            'isStudySession': False,
            'isPublic': True,
        }
        response = self.client.post('/api/learning/tests/', payload, format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)


class SubmissionOwnershipAPITest(LearningAPITestCase):
    """Skaters write only their own submissions; trainers manage everyone's."""

    def setUp(self):
        super().setUp()
        self.test_home = Test.objects.create(display_name='Home League', test_type=TestType.TEST)
        self.test_home.tenants.add(self.tenant_home)
        self.peer = User.objects.create_user(username='peer', password='testpass123', is_skater=True)
        self.peer.tenants.add(self.tenant_home)
        self.peer.current_tenant = self.tenant_home
        self.peer.save(update_fields=['current_tenant'])
        self.peer_submission = TestSubmission.objects.create(
            test=self.test_home, user=self.peer, answers='["peer"]',
        )

    def payload(self, user):
        return {'testId': self.test_home.id, 'userId': user.id, 'isFinished': True, 'answers': '["x"]'}

    def test_skater_creates_own_submission(self):
        self.set_token_for(self.skater_user)
        response = self.client.post('/api/learning/test-submissions/', self.payload(self.skater_user), format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(TestSubmission.objects.get(id=response.data['id']).user, self.skater_user)

    def test_skater_cannot_create_submission_for_peer(self):
        self.set_token_for(self.skater_user)
        response = self.client.post('/api/learning/test-submissions/', self.payload(self.peer), format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(TestSubmission.objects.filter(user=self.peer).count(), 1)

    def test_skater_cannot_update_peer_submission(self):
        self.set_token_for(self.skater_user)
        response = self.client.put(
            f'/api/learning/test-submissions/?id={self.peer_submission.id}',
            {'answers': '["overwritten"]'}, format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.peer_submission.refresh_from_db()
        self.assertEqual(self.peer_submission.answers, '["peer"]')

    def test_skater_updates_own_submission(self):
        own = TestSubmission.objects.create(test=self.test_home, user=self.skater_user, answers='[]')
        self.set_token_for(self.skater_user)
        response = self.client.put(
            f'/api/learning/test-submissions/?id={own.id}', {'answers': '["mine"]'}, format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        own.refresh_from_db()
        self.assertEqual(own.answers, '["mine"]')

    def test_skater_cannot_hand_own_submission_to_peer(self):
        own = TestSubmission.objects.create(test=self.test_home, user=self.skater_user, answers='[]')
        self.set_token_for(self.skater_user)
        response = self.client.put(
            f'/api/learning/test-submissions/?id={own.id}', {'userId': self.peer.id}, format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        own.refresh_from_db()
        self.assertEqual(own.user, self.skater_user)

    def test_skater_cannot_read_peer_submissions(self):
        self.set_token_for(self.skater_user)
        response = self.client.get(f'/api/learning/test-submissions/?testId={self.test_home.id}')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, [])
        response = self.client.get(f'/api/learning/test-submissions/?id={self.peer_submission.id}')
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_trainer_reads_peer_submissions(self):
        response = self.client.get(f'/api/learning/test-submissions/?testId={self.test_home.id}')
        self.assertEqual([item['userId'] for item in response.data], [self.peer.id])

    def test_trainer_manages_peer_submission(self):
        response = self.client.post('/api/learning/test-submissions/', self.payload(self.peer), format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        response = self.client.put(
            f'/api/learning/test-submissions/?id={self.peer_submission.id}',
            {'answers': '["corrected"]'}, format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.peer_submission.refresh_from_db()
        self.assertEqual(self.peer_submission.answers, '["corrected"]')


# =============================================================================
# Permitted actions (which edit/delete buttons the frontend shows)
# =============================================================================

class LearningActionsTest(ActionsAPITestCase):
    def setUp(self):
        super().setUp()
        self.test = Test.objects.create(display_name='Quiz', category=TestCategory.RULES, test_type=TestType.TEST)
        self.test.tenants.add(self.home)
        self.question = TestQuestion.objects.create(test=self.test, question='Q?')
        self.submission = TestSubmission.objects.create(test=self.test, user=self.skater)

    def assertManagedActions(self, url, record_id):
        """Edit for test managers; delete only when the record is in their active league."""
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

    def test_test_actions(self):
        self.assertManagedActions('/api/learning/tests/actions/', self.test.id)

    def test_test_question_actions(self):
        self.assertManagedActions('/api/learning/test-questions/actions/', self.question.id)

    def test_test_submission_actions(self):
        url = '/api/learning/test-submissions/actions/'
        # Skaters may edit (their own) submissions; only test managers may delete.
        self.assertActions(url, {
            self.admin: ['edit'], self.trainer: ['edit'], self.outsider: ['edit'], self.skater: ['edit'],
            self.bench: status.HTTP_403_FORBIDDEN, self.no_role: status.HTTP_403_FORBIDDEN,
            None: status.HTTP_401_UNAUTHORIZED,
        })
        self.assertActions(f'{url}?id={self.submission.id}', {
            self.admin: ['edit', 'delete'], self.trainer: ['edit', 'delete'],
            self.outsider: ['edit'], self.skater: ['edit'],
            self.bench: status.HTTP_403_FORBIDDEN, self.no_role: status.HTTP_403_FORBIDDEN,
            None: status.HTTP_401_UNAUTHORIZED,
        })
        self.assertActions(f'{url}?id=999999', {self.trainer: ['edit']})
