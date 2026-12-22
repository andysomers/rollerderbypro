"""URL routing for the planning module."""
from django.urls import path

from . import crew_views, views

urlpatterns = [
    path('events/', views.events, name='planning-events'),
    path('events/actions/', views.event_actions, name='planning-event-actions'),
    path('games/', views.games, name='planning-games'),
    path('charters/', views.charters, name='planning-charters'),
    path('charter-skaters/', views.charter_skaters, name='planning-charter-skaters'),
    path('positions/', views.positions, name='planning-positions'),
    path('officials/', views.officials, name='planning-officials'),
    path('applications/', views.applications, name='planning-applications'),
    path('crew/', views.crew, name='planning-crew'),
    path('import/preview/', views.import_preview, name='planning-import-preview'),
    path('import/<kind>/', views.import_sheet, name='planning-import'),
    path('crew/changes/', views.crew_changes, name='planning-crew-changes'),
    path('changes/', views.event_changes, name='planning-changes'),
    path('crew/revert/', views.crew_revert, name='planning-crew-revert'),
    path('crew/totals/', views.crew_totals, name='planning-crew-totals'),
    path('event-crews/', crew_views.event_crews, name='planning-event-crews'),
    path('event-crew-members/', crew_views.event_crew_members, name='planning-event-crew-members'),
    path('event-roles/', crew_views.event_roles, name='planning-event-roles'),
    path('game-crews/', crew_views.game_crews, name='planning-game-crews'),
    path('crew-proposal/', crew_views.crew_proposal, name='planning-crew-proposal'),
    path('crew-proposal/accept/', crew_views.crew_proposal_accept, name='planning-crew-proposal-accept'),
    path('rosters/', views.rosters, name='planning-rosters'),
]
