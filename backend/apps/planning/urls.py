"""URL routing for the planning module."""
from django.urls import path

from . import views

urlpatterns = [
    path('events/', views.events, name='planning-events'),
    path('events/actions/', views.event_actions, name='planning-event-actions'),
    path('games/', views.games, name='planning-games'),
    path('charters/', views.charters, name='planning-charters'),
    path('charter-skaters/', views.charter_skaters, name='planning-charter-skaters'),
    path('rosters/', views.rosters, name='planning-rosters'),
]
