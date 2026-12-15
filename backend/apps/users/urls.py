from django.urls import path

from . import views

urlpatterns = [
    path('current/', views.current_user, name='current_user'),
    path('users/', views.users, name='users'),
    path('users/events/', views.user_events, name='user_events'),
    path('users/sync/', views.sync_users, name='sync_users'),
    path('tenants/', views.tenants, name='tenants'),
]
