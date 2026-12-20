"""
URL configuration.
"""
from django.urls import include, path

urlpatterns = [
    path('api/auth/', include('apps.authentication.urls')),
    path('api/user/', include('apps.users.urls')),
    path('api/stats/', include('apps.stats.urls')),
    path('api/courses/', include('apps.courses.urls')),
    path('api/learning/', include('apps.learning.urls')),
    path('api/planning/', include('apps.planning.urls')),
]
