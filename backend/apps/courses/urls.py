"""
URL routing for courses module.
"""
from django.urls import path

from . import views

urlpatterns = [
    # Enum endpoints
    path('skill-category/', views.skill_categories, name='skill-categories'),
    path('course-status/', views.course_statuses, name='course-statuses'),
    path('skill-status/', views.skill_statuses, name='skill-statuses'),

    # Courses
    path('courses/', views.courses, name='courses'),
    path('courses/actions/', views.course_actions, name='course-actions'),

    # Skills
    path('skills/', views.skills, name='skills'),
    path('skills/actions/', views.skill_actions, name='skill-actions'),

    # Course Skills
    path('course-skills/', views.course_skills, name='course-skills'),
    path('course-skills/actions/', views.course_skill_actions, name='course-skill-actions'),

    # Course Participants
    path('course-participants/', views.course_participants, name='course-participants'),
    path('course-participants/actions/', views.course_participant_actions, name='course-participant-actions'),

    # Skill Users
    path('skill-users/', views.skill_users, name='skill-users'),
    path('skill-users/actions/', views.skill_user_actions, name='skill-user-actions'),
]
