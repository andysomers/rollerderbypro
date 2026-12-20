import os
import sys

from django.apps import AppConfig


def serves_requests():
    """True in a gunicorn worker or the dev server, not for manage.py commands, migrations or tests."""
    if 'gunicorn' in os.path.basename(sys.argv[0]):
        return True
    return 'runserver' in sys.argv and os.environ.get('RUN_MAIN') == 'true'


class PlanningConfig(AppConfig):
    default_auto_field = 'django.db.models.BigAutoField'
    name = 'apps.planning'

    def ready(self):
        if serves_requests() and os.environ.get('PLANNING_SCHEDULER', 'on') != 'off':
            from .purge import start_daily_scheduler
            start_daily_scheduler()
