"""
Django development settings.
"""
import os
import sys

from .base import *  # noqa: F401, F403
from .base import DATABASES

DEBUG = True

ALLOWED_HOSTS = ['*']

# CORS - allow all origins in development
CORS_ALLOW_ALL_ORIGINS = True

CSRF_TRUSTED_ORIGINS = [
    'http://localhost:4200',
    'http://127.0.0.1:4200',
    'http://localhost:8080',
    'http://127.0.0.1:8080',
]
CSRF_COOKIE_SECURE = False

# Database - use docker service name
DATABASES['default']['HOST'] = os.environ.get('DB_HOST', 'mysql')

# Use SQLite for tests (faster and doesn't require special DB permissions)
if 'test' in sys.argv:
    DATABASES['default'] = {
        'ENGINE': 'django.db.backends.sqlite3',
        'NAME': ':memory:',
    }
