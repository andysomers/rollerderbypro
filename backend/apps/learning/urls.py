"""
URL routing for learning module.
"""
from django.urls import path

from . import views

urlpatterns = [
    # Enum endpoints
    path('test-category/', views.test_categories, name='test-categories'),
    path('test-type/', views.test_types, name='test-types'),

    # Tests
    path('tests/', views.tests, name='tests'),
    path('tests/actions/', views.test_actions, name='test-actions'),

    # Test Questions
    path('test-questions/', views.test_questions, name='test-questions'),
    path('test-questions/actions/', views.test_question_actions, name='test-question-actions'),

    # Test Submissions
    path('test-submissions/', views.test_submissions, name='test-submissions'),
    path('test-submissions/actions/', views.test_submission_actions, name='test-submission-actions'),
]
