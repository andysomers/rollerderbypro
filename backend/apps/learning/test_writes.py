"""Write-path tests for learning: test update/delete, question writes, submission delete/scoping."""
from rest_framework import status
from rest_framework.test import APIClient

from apps.users.models import Tenant
from apps.users.testing import make_user

from .models import Test, TestQuestion, TestSubmission, TestType
from .tests import LearningAPITestCase

TESTS_URL = '/api/learning/tests/'
QUESTIONS_URL = '/api/learning/test-questions/'
SUBMISSIONS_URL = '/api/learning/test-submissions/'


class WriteFixtureMixin:
    """A home test and an away test, each owned by exactly one league."""

    def setUp(self):
        super().setUp()
        self.test_home = Test.objects.create(display_name='Home Test', test_type=TestType.TEST)
        self.test_home.tenants.add(self.tenant_home)
        self.test_away = Test.objects.create(display_name='Away Test', test_type=TestType.TEST)
        self.test_away.tenants.add(self.tenant_away)

    def no_tenant_trainer(self):
        user = make_user('drifter', tenants=(self.tenant_home,), is_trainer=True)
        self.assertIsNone(user.current_tenant_id)
        return user


class TestUpdateAPITest(WriteFixtureMixin, LearningAPITestCase):
    def test_trainer_updates_test_fields(self):
        response = self.client.put(
            f'{TESTS_URL}?id={self.test_home.id}',
            {'displayName': 'Renamed', 'description': 'New text', 'difficulty': 3},
            format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['displayName'], 'Renamed')
        self.assertEqual(response.data['difficulty'], 3)
        self.test_home.refresh_from_db()
        self.assertEqual(self.test_home.display_name, 'Renamed')
        self.assertEqual(self.test_home.description, 'New text')
        self.assertEqual(self.test_home.difficulty, 3)

    def test_partial_update_keeps_other_fields(self):
        self.test_home.description = 'Keep me'
        self.test_home.save()
        response = self.client.put(f'{TESTS_URL}?id={self.test_home.id}', {'displayName': 'Only name'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.test_home.refresh_from_db()
        self.assertEqual(self.test_home.display_name, 'Only name')
        self.assertEqual(self.test_home.description, 'Keep me')
        self.assertEqual(self.test_home.test_type, TestType.TEST)

    def test_update_replaces_tenants(self):
        response = self.client.put(
            f'{TESTS_URL}?id={self.test_home.id}', {'tenantIds': [self.tenant_away.id]}, format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['tenantIds'], [self.tenant_away.id])
        self.assertEqual(list(self.test_home.tenants.values_list('id', flat=True)), [self.tenant_away.id])

    def test_update_without_tenant_ids_keeps_tenants(self):
        self.client.put(f'{TESTS_URL}?id={self.test_home.id}', {'displayName': 'X'}, format='json')
        self.assertEqual(list(self.test_home.tenants.values_list('id', flat=True)), [self.tenant_home.id])

    def test_update_with_empty_tenant_ids_is_rejected_and_unchanged(self):
        response = self.client.put(
            f'{TESTS_URL}?id={self.test_home.id}', {'displayName': 'X', 'tenantIds': []}, format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('tenantIds', response.data)
        self.test_home.refresh_from_db()
        self.assertEqual(self.test_home.display_name, 'Home Test')
        self.assertEqual(self.test_home.tenants.count(), 1)

    def test_update_with_foreign_tenant_is_rejected_and_unchanged(self):
        third, _ = Tenant.objects.get_or_create(name='Third League')
        response = self.client.put(f'{TESTS_URL}?id={self.test_home.id}', {'tenantIds': [third.id]}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('tenantIds', response.data)
        self.assertEqual(list(self.test_home.tenants.values_list('id', flat=True)), [self.tenant_home.id])

    def test_update_with_invalid_category_is_rejected_and_unchanged(self):
        response = self.client.put(
            f'{TESTS_URL}?id={self.test_home.id}', {'displayName': 'X', 'category': 'NOPE'}, format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('category', response.data)
        self.test_home.refresh_from_db()
        self.assertEqual(self.test_home.display_name, 'Home Test')

    def test_update_of_other_tenants_test_is_not_found_and_unchanged(self):
        response = self.client.put(f'{TESTS_URL}?id={self.test_away.id}', {'displayName': 'Hacked'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.test_away.refresh_from_db()
        self.assertEqual(self.test_away.display_name, 'Away Test')

    def test_update_refused_without_manage_scope(self):
        for name, user in {'skater': self.skater_user, 'bench': self.bench_user, 'no_role': self.no_role_user}.items():
            with self.subTest(user=name):
                self.set_token_for(user)
                response = self.client.put(f'{TESTS_URL}?id={self.test_home.id}', {'displayName': 'X'}, format='json')
                self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
                self.test_home.refresh_from_db()
                self.assertEqual(self.test_home.display_name, 'Home Test')

    def test_update_without_current_tenant_is_forbidden_and_unchanged(self):
        self.set_token_for(self.no_tenant_trainer())
        response = self.client.put(f'{TESTS_URL}?id={self.test_home.id}', {'displayName': 'X'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.test_home.refresh_from_db()
        self.assertEqual(self.test_home.display_name, 'Home Test')

    def test_update_without_id_is_bad_request(self):
        response = self.client.put(TESTS_URL, {'displayName': 'X'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_update_requires_authentication(self):
        self.client = APIClient()
        response = self.client.put(f'{TESTS_URL}?id={self.test_home.id}', {'displayName': 'X'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.test_home.refresh_from_db()
        self.assertEqual(self.test_home.display_name, 'Home Test')


class TestDeleteAPITest(WriteFixtureMixin, LearningAPITestCase):
    def test_trainer_deletes_test_with_questions_and_submissions(self):
        question = TestQuestion.objects.create(test=self.test_home, question='Q')
        submission = TestSubmission.objects.create(test=self.test_home, user=self.skater_user, answers='[]')
        response = self.client.delete(f'{TESTS_URL}?id={self.test_home.id}')
        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(Test.objects.filter(id=self.test_home.id).exists())
        self.assertFalse(TestQuestion.objects.filter(id=question.id).exists())
        self.assertFalse(TestSubmission.objects.filter(id=submission.id).exists())

    def test_delete_leaves_other_tests_alone(self):
        TestQuestion.objects.create(test=self.test_away, question='Away Q')
        self.client.delete(f'{TESTS_URL}?id={self.test_home.id}')
        self.assertTrue(Test.objects.filter(id=self.test_away.id).exists())
        self.assertEqual(TestQuestion.objects.filter(test=self.test_away).count(), 1)

    def test_delete_of_other_tenants_test_is_not_found_and_unchanged(self):
        question = TestQuestion.objects.create(test=self.test_away, question='Away Q')
        response = self.client.delete(f'{TESTS_URL}?id={self.test_away.id}')
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(Test.objects.filter(id=self.test_away.id).exists())
        self.assertTrue(TestQuestion.objects.filter(id=question.id).exists())

    def test_delete_refused_without_manage_scope(self):
        for name, user in {'skater': self.skater_user, 'bench': self.bench_user}.items():
            with self.subTest(user=name):
                self.set_token_for(user)
                response = self.client.delete(f'{TESTS_URL}?id={self.test_home.id}')
                self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
                self.assertTrue(Test.objects.filter(id=self.test_home.id).exists())

    def test_delete_without_current_tenant_is_forbidden_and_unchanged(self):
        self.set_token_for(self.no_tenant_trainer())
        response = self.client.delete(f'{TESTS_URL}?id={self.test_home.id}')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(Test.objects.filter(id=self.test_home.id).exists())

    def test_delete_without_id_is_bad_request(self):
        response = self.client.delete(TESTS_URL)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(Test.objects.count(), 2)

    def test_delete_requires_authentication(self):
        self.client = APIClient()
        response = self.client.delete(f'{TESTS_URL}?id={self.test_home.id}')
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertTrue(Test.objects.filter(id=self.test_home.id).exists())


class TestQuestionWriteAPITest(WriteFixtureMixin, LearningAPITestCase):
    def payload(self, test=None, **overrides):
        data = {
            'testId': (test or self.test_home).id,
            'question': 'Which track is flat?',
            'answers': '["a","b"]',
            'rationale': 'Because',
        }
        data.update(overrides)
        return data

    def test_trainer_creates_question(self):
        response = self.client.post(QUESTIONS_URL, self.payload(), format='json')
        self.assertEqual(response.status_code, status.HTTP_201_CREATED)
        self.assertEqual(response.data['question'], 'Which track is flat?')
        self.assertEqual(response.data['testId'], self.test_home.id)
        question = TestQuestion.objects.get(id=response.data['id'])
        self.assertEqual(question.test, self.test_home)
        self.assertEqual(question.answers, '["a","b"]')
        self.assertEqual(question.rationale, 'Because')

    def test_create_for_other_tenants_test_is_not_found_and_nothing_created(self):
        response = self.client.post(QUESTIONS_URL, self.payload(self.test_away), format='json')
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertEqual(TestQuestion.objects.count(), 0)

    def test_create_without_question_text_is_rejected(self):
        data = self.payload()
        del data['question']
        response = self.client.post(QUESTIONS_URL, data, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('question', response.data)
        self.assertEqual(TestQuestion.objects.count(), 0)

    def test_create_without_test_id_is_rejected(self):
        data = self.payload()
        del data['testId']
        response = self.client.post(QUESTIONS_URL, data, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('testId', response.data)
        self.assertEqual(TestQuestion.objects.count(), 0)

    def test_create_refused_without_manage_scope(self):
        for name, user in {'skater': self.skater_user, 'bench': self.bench_user}.items():
            with self.subTest(user=name):
                self.set_token_for(user)
                response = self.client.post(QUESTIONS_URL, self.payload(), format='json')
                self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
                self.assertEqual(TestQuestion.objects.count(), 0)

    def test_create_without_current_tenant_is_forbidden(self):
        self.set_token_for(self.no_tenant_trainer())
        response = self.client.post(QUESTIONS_URL, self.payload(), format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertEqual(TestQuestion.objects.count(), 0)

    def test_create_requires_authentication(self):
        self.client = APIClient()
        response = self.client.post(QUESTIONS_URL, self.payload(), format='json')
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertEqual(TestQuestion.objects.count(), 0)

    def test_trainer_updates_question(self):
        question = TestQuestion.objects.create(test=self.test_home, question='Old', answers='[]', rationale='r')
        response = self.client.put(
            f'{QUESTIONS_URL}?id={question.id}', {'question': 'New', 'answers': '["x"]'}, format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['question'], 'New')
        question.refresh_from_db()
        self.assertEqual(question.question, 'New')
        self.assertEqual(question.answers, '["x"]')
        self.assertEqual(question.rationale, 'r')
        self.assertEqual(question.test, self.test_home)

    def test_update_can_move_question_to_another_test_of_same_tenant(self):
        other = Test.objects.create(display_name='Second Home Test', test_type=TestType.TEST)
        other.tenants.add(self.tenant_home)
        question = TestQuestion.objects.create(test=self.test_home, question='Q')
        response = self.client.put(f'{QUESTIONS_URL}?id={question.id}', {'testId': other.id}, format='json')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        question.refresh_from_db()
        self.assertEqual(question.test, other)

    def test_update_moving_question_to_other_tenants_test_is_not_found_and_unchanged(self):
        question = TestQuestion.objects.create(test=self.test_home, question='Q')
        response = self.client.put(
            f'{QUESTIONS_URL}?id={question.id}', {'testId': self.test_away.id, 'question': 'Moved'}, format='json',
        )
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        question.refresh_from_db()
        self.assertEqual(question.test, self.test_home)
        self.assertEqual(question.question, 'Q')

    def test_update_of_other_tenants_question_is_not_found_and_unchanged(self):
        question = TestQuestion.objects.create(test=self.test_away, question='Away Q')
        response = self.client.put(f'{QUESTIONS_URL}?id={question.id}', {'question': 'Hacked'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        question.refresh_from_db()
        self.assertEqual(question.question, 'Away Q')

    def test_update_with_blank_question_is_rejected_and_unchanged(self):
        question = TestQuestion.objects.create(test=self.test_home, question='Q')
        response = self.client.put(f'{QUESTIONS_URL}?id={question.id}', {'question': ''}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertIn('question', response.data)
        question.refresh_from_db()
        self.assertEqual(question.question, 'Q')

    def test_update_refused_without_manage_scope(self):
        question = TestQuestion.objects.create(test=self.test_home, question='Q')
        self.set_token_for(self.skater_user)
        response = self.client.put(f'{QUESTIONS_URL}?id={question.id}', {'question': 'X'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        question.refresh_from_db()
        self.assertEqual(question.question, 'Q')

    def test_update_without_current_tenant_is_forbidden(self):
        question = TestQuestion.objects.create(test=self.test_home, question='Q')
        self.set_token_for(self.no_tenant_trainer())
        response = self.client.put(f'{QUESTIONS_URL}?id={question.id}', {'question': 'X'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        question.refresh_from_db()
        self.assertEqual(question.question, 'Q')

    def test_update_without_id_is_bad_request(self):
        response = self.client.put(QUESTIONS_URL, {'question': 'X'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_update_requires_authentication(self):
        question = TestQuestion.objects.create(test=self.test_home, question='Q')
        self.client = APIClient()
        response = self.client.put(f'{QUESTIONS_URL}?id={question.id}', {'question': 'X'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)

    def test_trainer_deletes_question(self):
        question = TestQuestion.objects.create(test=self.test_home, question='Q')
        keep = TestQuestion.objects.create(test=self.test_home, question='Keep')
        response = self.client.delete(f'{QUESTIONS_URL}?id={question.id}')
        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(TestQuestion.objects.filter(id=question.id).exists())
        self.assertTrue(TestQuestion.objects.filter(id=keep.id).exists())
        self.assertTrue(Test.objects.filter(id=self.test_home.id).exists())

    def test_delete_of_other_tenants_question_is_not_found_and_unchanged(self):
        question = TestQuestion.objects.create(test=self.test_away, question='Away Q')
        response = self.client.delete(f'{QUESTIONS_URL}?id={question.id}')
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(TestQuestion.objects.filter(id=question.id).exists())

    def test_delete_refused_without_manage_scope(self):
        question = TestQuestion.objects.create(test=self.test_home, question='Q')
        for name, user in {'skater': self.skater_user, 'bench': self.bench_user}.items():
            with self.subTest(user=name):
                self.set_token_for(user)
                response = self.client.delete(f'{QUESTIONS_URL}?id={question.id}')
                self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
                self.assertTrue(TestQuestion.objects.filter(id=question.id).exists())

    def test_delete_without_current_tenant_is_forbidden(self):
        question = TestQuestion.objects.create(test=self.test_home, question='Q')
        self.set_token_for(self.no_tenant_trainer())
        response = self.client.delete(f'{QUESTIONS_URL}?id={question.id}')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(TestQuestion.objects.filter(id=question.id).exists())

    def test_delete_without_id_is_bad_request(self):
        TestQuestion.objects.create(test=self.test_home, question='Q')
        response = self.client.delete(QUESTIONS_URL)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(TestQuestion.objects.count(), 1)

    def test_delete_requires_authentication(self):
        question = TestQuestion.objects.create(test=self.test_home, question='Q')
        self.client = APIClient()
        response = self.client.delete(f'{QUESTIONS_URL}?id={question.id}')
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertTrue(TestQuestion.objects.filter(id=question.id).exists())


class TestQuestionReadAPITest(WriteFixtureMixin, LearningAPITestCase):
    def test_get_by_id_returns_full_body(self):
        question = TestQuestion.objects.create(
            test=self.test_home, question='Q1', answers='["a"]', rationale='Why',
        )
        response = self.client.get(f'{QUESTIONS_URL}?id={question.id}')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, {
            'id': question.id, 'testId': self.test_home.id, 'question': 'Q1', 'answers': '["a"]', 'rationale': 'Why',
        })

    def test_test_id_filter_returns_exactly_that_tests_questions(self):
        other = Test.objects.create(display_name='Second Home Test', test_type=TestType.TEST)
        other.tenants.add(self.tenant_home)
        first = TestQuestion.objects.create(test=self.test_home, question='First')
        second = TestQuestion.objects.create(test=self.test_home, question='Second')
        TestQuestion.objects.create(test=other, question='Elsewhere')
        TestQuestion.objects.create(test=self.test_away, question='Away')
        response = self.client.get(f'{QUESTIONS_URL}?testId={self.test_home.id}')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual([item['id'] for item in response.data], [first.id, second.id])

    def test_test_id_filter_of_other_tenants_test_returns_nothing(self):
        TestQuestion.objects.create(test=self.test_away, question='Away')
        response = self.client.get(f'{QUESTIONS_URL}?testId={self.test_away.id}')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data, [])

    def test_skater_can_read_questions(self):
        question = TestQuestion.objects.create(test=self.test_home, question='Q1')
        self.set_token_for(self.skater_user)
        response = self.client.get(f'{QUESTIONS_URL}?id={question.id}')
        self.assertEqual(response.status_code, status.HTTP_200_OK)
        self.assertEqual(response.data['question'], 'Q1')

    def test_user_without_tests_scope_cannot_read_questions(self):
        question = TestQuestion.objects.create(test=self.test_home, question='Q1')
        self.set_token_for(self.no_role_user)
        response = self.client.get(f'{QUESTIONS_URL}?id={question.id}')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)

    def test_unknown_id_is_not_found(self):
        response = self.client.get(f'{QUESTIONS_URL}?id=999999')
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)

    def test_reads_require_authentication(self):
        self.client = APIClient()
        response = self.client.get(QUESTIONS_URL)
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)


class TestSubmissionWriteScopingAPITest(WriteFixtureMixin, LearningAPITestCase):
    def test_trainer_delete_leaves_other_submissions(self):
        target = TestSubmission.objects.create(test=self.test_home, user=self.skater_user, answers='[]')
        keep = TestSubmission.objects.create(test=self.test_home, user=self.user, answers='[]')
        response = self.client.delete(f'{SUBMISSIONS_URL}?id={target.id}')
        self.assertEqual(response.status_code, status.HTTP_204_NO_CONTENT)
        self.assertFalse(TestSubmission.objects.filter(id=target.id).exists())
        self.assertTrue(TestSubmission.objects.filter(id=keep.id).exists())
        self.assertTrue(Test.objects.filter(id=self.test_home.id).exists())

    def test_delete_of_other_tenants_submission_is_not_found_and_unchanged(self):
        away = TestSubmission.objects.create(test=self.test_away, user=self.user, answers='["away"]')
        response = self.client.delete(f'{SUBMISSIONS_URL}?id={away.id}')
        self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
        self.assertTrue(TestSubmission.objects.filter(id=away.id).exists())

    def test_delete_refused_without_manage_scope(self):
        own = TestSubmission.objects.create(test=self.test_home, user=self.bench_user, answers='[]')
        self.set_token_for(self.bench_user)
        response = self.client.delete(f'{SUBMISSIONS_URL}?id={own.id}')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(TestSubmission.objects.filter(id=own.id).exists())

    def test_delete_without_current_tenant_is_forbidden(self):
        submission = TestSubmission.objects.create(test=self.test_home, user=self.skater_user, answers='[]')
        self.set_token_for(self.no_tenant_trainer())
        response = self.client.delete(f'{SUBMISSIONS_URL}?id={submission.id}')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        self.assertTrue(TestSubmission.objects.filter(id=submission.id).exists())

    def test_delete_without_id_is_bad_request(self):
        TestSubmission.objects.create(test=self.test_home, user=self.skater_user, answers='[]')
        response = self.client.delete(SUBMISSIONS_URL)
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)
        self.assertEqual(TestSubmission.objects.count(), 1)

    def test_delete_requires_authentication(self):
        submission = TestSubmission.objects.create(test=self.test_home, user=self.skater_user, answers='[]')
        self.client = APIClient()
        response = self.client.delete(f'{SUBMISSIONS_URL}?id={submission.id}')
        self.assertEqual(response.status_code, status.HTTP_401_UNAUTHORIZED)
        self.assertTrue(TestSubmission.objects.filter(id=submission.id).exists())

    def test_update_moving_submission_to_other_tenants_test_is_not_found_and_unchanged(self):
        submission = TestSubmission.objects.create(test=self.test_home, user=self.skater_user, answers='["a"]')
        for name, user in {'trainer': self.user, 'skater': self.skater_user}.items():
            with self.subTest(user=name):
                self.set_token_for(user)
                response = self.client.put(
                    f'{SUBMISSIONS_URL}?id={submission.id}',
                    {'testId': self.test_away.id, 'answers': '["moved"]'}, format='json',
                )
                self.assertEqual(response.status_code, status.HTTP_404_NOT_FOUND)
                submission.refresh_from_db()
                self.assertEqual(submission.test, self.test_home)
                self.assertEqual(submission.answers, '["a"]')

    def test_update_without_id_is_bad_request(self):
        response = self.client.put(SUBMISSIONS_URL, {'answers': '["x"]'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_400_BAD_REQUEST)

    def test_update_without_current_tenant_is_forbidden(self):
        submission = TestSubmission.objects.create(test=self.test_home, user=self.skater_user, answers='["a"]')
        self.set_token_for(self.no_tenant_trainer())
        response = self.client.put(f'{SUBMISSIONS_URL}?id={submission.id}', {'answers': '["x"]'}, format='json')
        self.assertEqual(response.status_code, status.HTTP_403_FORBIDDEN)
        submission.refresh_from_db()
        self.assertEqual(submission.answers, '["a"]')
