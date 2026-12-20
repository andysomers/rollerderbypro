"""Removing personal data of officials a set number of weeks after their event (see Event.contact_retention_weeks).

Email addresses are only needed to contact the officials while the event is organised. Parsed CV data (not built yet) follows the
same rule: when it exists, it is removed here too and only `Official.cv_url` stays.
"""
import datetime
import time

from django.utils import timezone

from .models import Event, OfficialApplication

_last_run = None
THROTTLE_SECONDS = 3600


def purge_expired_contacts(today=None, dry_run=False):
    """Clear the email address of every application whose event ended more than its retention weeks ago. Returns how many."""
    today = today or timezone.localdate()
    cleared = 0
    for event in Event.objects.filter(applications__email__gt='').distinct():
        if event.end_date + datetime.timedelta(weeks=event.contact_retention_weeks) >= today:
            continue
        applications = OfficialApplication.objects.filter(event=event, email__gt='')
        cleared += applications.count()
        if not dry_run:
            applications.update(email='')
    return cleared


def purge_if_due():
    """Run the purge at most once an hour from normal use, so it also happens where nothing schedules the command."""
    global _last_run
    if _last_run is not None and time.monotonic() - _last_run < THROTTLE_SECONDS:
        return
    _last_run = time.monotonic()
    purge_expired_contacts()
