"""
URL routing for stats module.
"""
from django.urls import path

from . import views

urlpatterns = [
    # Leagues
    path('leagues/', views.leagues, name='leagues'),
    path('leagues/actions/', views.league_actions, name='league-actions'),

    # Teams
    path('teams/', views.teams, name='teams'),
    path('teams/actions/', views.team_actions, name='team-actions'),

    # Skaters
    path('skaters/', views.skaters, name='skaters'),
    path('skaters/actions/', views.skater_actions, name='skater-actions'),

    # Team colors
    path('colors/', views.team_colors, name='team-colors'),

    # Games
    path('games/', views.games, name='games'),
    path('games/live/', views.game_live, name='game-live'),
    path('games/actions/', views.game_actions, name='game-actions'),

    # Team Lines
    path('team-lines/', views.team_lines, name='team-lines'),
    path('team-lines/actions/', views.team_line_actions, name='team-line-actions'),

    # Jams
    path('jams/', views.jams, name='jams'),
    path('jams/actions/', views.jam_actions, name='jam-actions'),

    # StatsBooks
    path('statsbooks/', views.statsbooks, name='statsbooks'),
    path('statsbooks/jams/', views.statsbook_jams, name='statsbook-jams'),
]
