"""Tests for learning module with tenant-aware access."""
from rest_framework import status
from rest_framework.test import APIClient, APITestCase

from apps.users.models import Tenant, User
from apps.users.testing import ActionsAPITestCase, make_user

from .models import Test, TestCategory, TestQuestion, TestSubmission, TestType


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

        self.bench_user = make_user('bench', self.tenant_home, is_bench=True)
        self.no_role_user = make_user('no_role', self.tenant_home)

        self.client.force_authenticate(user=self.user)

    def set_token_for(self, user):
        self.client.force_authenticate(user=user)


class EnumAPITest(LearningAPITestCase):
    def test_test_categories_lists_every_category(self):
        response = self.client.get('/api/learning/test-category/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, ['ROOKIES', 'OFFICIATING_RULES', 'RULES', 'STRATEGIES'])

    def test_test_types_lists_every_type(self):
        response = self.client.get('/api/learning/test-type/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, ['mandatory', 'test', 'practice', 'none'])


class TestAPITest(LearningAPITestCase):
    def setUp(self):
        super().setUp()
        self.tenant_third, _ = Tenant.objects.get_or_create(name='Third League')

    def payload(self, **overrides):
        data = {
            'displayName': 'New Test',
            'description': 'A new test',
            'category': TestCategory.RULES,
            'type': TestType.TEST,
            'isStudySession': False,
            'isPublic': True,
        }
        data.update(overrides)
        return data

    def test_tests_are_filtered_by_current_tenant(self):
        home_test = Test.objects.create(display_name='Home Test', test_type=TestType.TEST)
        home_test.tenants.add(self.tenant_home)
        away_test = Test.objects.create(display_name='Away Test', test_type=TestType.TEST)
        away_test.tenants.add(self.tenant_away)

        response = self.client.get('/api/learning/tests/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([item['displayName'] for item in response.data], ['Home Test'])

    def test_get_by_id_returns_test_of_current_tenant(self):
        home_test = Test.objects.create(display_name='Home Test', test_type=TestType.TEST)
        home_test.tenants.add(self.tenant_home)

        response = self.client.get(f'/api/learning/tests/?id={home_test.id}')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['id'], home_test.id)
        self.assertEqual(response.data['displayName'], 'Home Test')

    def test_get_by_id_of_other_tenants_test_is_not_found(self):
        away_test = Test.objects.create(display_name='Away Test', test_type=TestType.TEST)
        away_test.tenants.add(self.tenant_away)

        response = self.client.get(f'/api/learning/tests/?id={away_test.id}')
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_list_filters_by_category(self):
        rules = Test.objects.create(display_name='Rules', category=TestCategory.RULES, test_type=TestType.TEST)
        rookies = Test.objects.create(display_name='Rookies', category=TestCategory.ROOKIES, test_type=TestType.TEST)
        rules.tenants.add(self.tenant_home)
        rookies.tenants.add(self.tenant_home)

        response = self.client.get(f'/api/learning/tests/?category={TestCategory.ROOKIES}')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([item['displayName'] for item in response.data], ['Rookies'])

    def test_list_filters_by_type(self):
        mandatory = Test.objects.create(display_name='Mandatory', test_type=TestType.MANDATORY)
        practice = Test.objects.create(display_name='Practice', test_type=TestType.PRACTICE)
        mandatory.tenants.add(self.tenant_home)
        practice.tenants.add(self.tenant_home)

        response = self.client.get(f'/api/learning/tests/?type={TestType.PRACTICE}')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([item['displayName'] for item in response.data], ['Practice'])

    def test_create_test_defaults_to_current_tenant(self):
        response = self.client.post('/api/learning/tests/', self.payload(), format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['displayName'], 'New Test')
        self.assertEqual(response.data['description'], 'A new test')
        self.assertEqual(response.data['category'], TestCategory.RULES)
        self.assertEqual(response.data['type'], TestType.TEST)
        self.assertFalse(response.data['isStudySession'])
        self.assertTrue(response.data['isPublic'])
        self.assertEqual(response.data['tenantIds'], [self.tenant_home.id])
        created = Test.objects.get(id=response.data['id'])
        self.assertEqual(set(created.tenants.values_list('id', flat=True)), {self.tenant_home.id})

    def test_create_test_for_chosen_tenants(self):
        response = self.client.post(
            '/api/learning/tests/',
            self.payload(tenantIds=[self.tenant_home.id, self.tenant_away.id]),
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        created = Test.objects.get(id=response.data['id'])
        self.assertEqual(
            set(created.tenants.values_list('id', flat=True)),
            {self.tenant_home.id, self.tenant_away.id},
        )

    def test_create_test_with_invalid_category_is_rejected(self):
        response = self.client.post('/api/learning/tests/', self.payload(category='NOT_A_CATEGORY'), format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('category', response.data)
        self.assertEqual(Test.objects.count(), 0)

    def test_create_test_without_display_name_is_rejected(self):
        data = self.payload()
        del data['displayName']
        response = self.client.post('/api/learning/tests/', data, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('displayName', response.data)
        self.assertEqual(Test.objects.count(), 0)

    def test_create_test_with_bad_tenant_ids_is_rejected(self):
        cases = {
            'not a list': self.tenant_home.id,
            'empty list': [],
            'not a number': ['abc'],
            'unknown tenant': [999999],
            'tenant the user is not a member of': [self.tenant_third.id],
        }
        for name, tenant_ids in cases.items():
            with self.subTest(case=name):
                response = self.client.post('/api/learning/tests/', self.payload(tenantIds=tenant_ids), format='json')
                self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
                self.assertIn('tenantIds', response.data)
                self.assertEqual(Test.objects.count(), 0)

    def test_create_test_refused_without_manage_scope(self):
        for name, user in {'skater': self.skater_user, 'bench': self.bench_user, 'no role': self.no_role_user}.items():
            with self.subTest(user=name):
                self.set_token_for(user)
                response = self.client.post('/api/learning/tests/', self.payload(displayName='Not Allowed'), format='json')
                self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
                self.assertEqual(Test.objects.count(), 0)

    def test_create_test_requires_authentication(self):
        anonymous = APIClient()
        response = anonymous.post('/api/learning/tests/', self.payload(), format='json')
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(Test.objects.count(), 0)

    def test_create_test_denied_without_current_tenant(self):
        self.user.current_tenant = None
        self.user.save(update_fields=['current_tenant'])

        response = self.client.post('/api/learning/tests/', self.payload(displayName='No Tenant Context'), format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(Test.objects.count(), 0)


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

    def test_question_by_id_of_current_tenant_is_returned(self):
        question = TestQuestion.objects.create(test=self.test_home, question='Q1')

        response = self.client.get(f'/api/learning/test-questions/?id={question.id}')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['question'], 'Q1')

    def test_question_by_id_of_other_tenants_test_is_not_found(self):
        question = TestQuestion.objects.create(test=self.test_away, question='Q2')

        response = self.client.get(f'/api/learning/test-questions/?id={question.id}')
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_submissions_follow_test_tenant(self):
        TestSubmission.objects.create(test=self.test_home, user=self.user, answers='[]')
        TestSubmission.objects.create(test=self.test_away, user=self.user, answers='[]')

        response = self.client.get('/api/learning/test-submissions/')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(len(response.data), 1)
        self.assertEqual(response.data[0]['testId'], self.test_home.id)
        self.assertEqual(response.data[0]['userDisplayName'], self.user.display_name)


class SubmissionOwnershipAPITest(LearningAPITestCase):
    """Skaters write only their own submissions; trainers manage everyone's."""

    def setUp(self):
        super().setUp()
        self.test_home = Test.objects.create(display_name='Home League', test_type=TestType.TEST)
        self.test_home.tenants.add(self.tenant_home)
        self.test_away = Test.objects.create(display_name='Away League', test_type=TestType.TEST)
        self.test_away.tenants.add(self.tenant_away)
        self.peer = User.objects.create_user(username='peer', password='testpass123', is_skater=True)
        self.peer.tenants.add(self.tenant_home)
        self.peer.current_tenant = self.tenant_home
        self.peer.save(update_fields=['current_tenant'])
        self.peer_submission = TestSubmission.objects.create(
            test=self.test_home, user=self.peer, answers='["peer"]',
        )

    def payload(self, user, test=None):
        return {'testId': (test or self.test_home).id, 'userId': user.id, 'isFinished': True, 'answers': '["x"]'}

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

    def test_submission_for_other_tenants_test_is_not_found_and_not_created(self):
        for name, user in {'trainer': self.user, 'skater': self.skater_user}.items():
            with self.subTest(user=name):
                self.set_token_for(user)
                response = self.client.post(
                    '/api/learning/test-submissions/', self.payload(user, self.test_away), format='json',
                )
                self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
                self.assertFalse(TestSubmission.objects.filter(test=self.test_away).exists())

    def test_update_of_submission_on_other_tenants_test_is_not_found_and_unchanged(self):
        away_submission = TestSubmission.objects.create(test=self.test_away, user=self.user, answers='["away"]')
        response = self.client.put(
            f'/api/learning/test-submissions/?id={away_submission.id}', {'answers': '["changed"]'}, format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        away_submission.refresh_from_db()
        self.assertEqual(away_submission.answers, '["away"]')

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

    def test_skater_lists_only_own_submissions(self):
        own = TestSubmission.objects.create(test=self.test_home, user=self.skater_user, answers='["mine"]')
        self.set_token_for(self.skater_user)
        response = self.client.get(f'/api/learning/test-submissions/?testId={self.test_home.id}')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([item['id'] for item in response.data], [own.id])
        self.assertEqual(response.data[0]['userId'], self.skater_user.id)

    def test_skater_cannot_read_peer_submission_by_id(self):
        self.set_token_for(self.skater_user)
        response = self.client.get(f'/api/learning/test-submissions/?id={self.peer_submission.id}')
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_skater_cannot_look_up_peer_submission_by_test_and_user(self):
        self.set_token_for(self.skater_user)
        response = self.client.get(
            f'/api/learning/test-submissions/?testId={self.test_home.id}&userId={self.peer.id}'
        )
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_trainer_reads_peer_submissions(self):
        response = self.client.get(f'/api/learning/test-submissions/?testId={self.test_home.id}')
        self.assertEqual([item['userId'] for item in response.data], [self.peer.id])

    def test_trainer_looks_up_single_submission_by_test_and_user(self):
        TestSubmission.objects.create(test=self.test_home, user=self.skater_user, answers='[]')
        response = self.client.get(
            f'/api/learning/test-submissions/?testId={self.test_home.id}&userId={self.peer.id}'
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['id'], self.peer_submission.id)
        self.assertEqual(response.data['userId'], self.peer.id)
        self.assertEqual(response.data['answers'], '["peer"]')

    def test_lookup_by_test_and_user_without_submission_is_not_found(self):
        response = self.client.get(
            f'/api/learning/test-submissions/?testId={self.test_home.id}&userId={self.skater_user.id}'
        )
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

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

    def test_skater_cannot_delete_own_submission(self):
        own = TestSubmission.objects.create(test=self.test_home, user=self.skater_user, answers='[]')
        self.set_token_for(self.skater_user)
        response = self.client.delete(f'/api/learning/test-submissions/?id={own.id}')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(TestSubmission.objects.filter(id=own.id).exists())

    def test_trainer_deletes_submission(self):
        response = self.client.delete(f'/api/learning/test-submissions/?id={self.peer_submission.id}')
        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(TestSubmission.objects.filter(id=self.peer_submission.id).exists())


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
