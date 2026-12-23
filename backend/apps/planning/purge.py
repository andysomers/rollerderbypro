"""Removing personal data of officials a set number of weeks after their event (see Event.contact_retention_weeks).

Email addresses are only needed to contact the officials while the event is organised. Parsed CV data (`OfficialApplication.cv_text`)
follows the same rule: it is removed here too and only `Official.cv_url` stays.
"""
import datetime
import logging
import threading
import time

from django.db import close_old_connections
from django.db.models import Q
from django.utils import timezone

from .models import Event, OfficialApplication

logger = logging.getLogger(__name__)
_last_run = None
THROTTLE_SECONDS = 3600


def contacts_expired(event, today=None):
    """True when the event is past its retention period, so no email address may be kept for it any more."""
    today = today or timezone.localdate()
    return event.end_date + datetime.timedelta(weeks=event.contact_retention_weeks) < today


def purge_expired_contacts(today=None, dry_run=False):
    """Clear the email address of every application whose event ended more than its retention weeks ago. Returns how many."""
    today = today or timezone.localdate()
    cleared = 0
    for event in Event.objects.filter(Q(applications__email__gt='') | Q(applications__cv_text__gt='')).distinct():
        if not contacts_expired(event, today):
            continue
        applications = OfficialApplication.objects.filter(Q(email__gt='') | Q(cv_text__gt=''), event=event)
        cleared += applications.count()
        if not dry_run:
            applications.update(email='', cv_text='')
    return cleared


def purge_if_due():
    """Run the purge at most once an hour from normal use, so it also happens where nothing schedules the command."""
    global _last_run
    if _last_run is not None and time.monotonic() - _last_run < THROTTLE_SECONDS:
        return
    try:
        purge_expired_contacts()
    except Exception:  # never fail a request because of the clean-up; it is tried again on the next listing
        logger.exception('Purging officials contacts failed')
        return
    _last_run = time.monotonic()


def daily_loop(interval_seconds=24 * 3600, first_delay_seconds=60):
    time.sleep(first_delay_seconds)
    while True:
        close_old_connections()  # a plain thread gets no request signals: drop the connection the server closed while this slept
        try:
            purge_expired_contacts()
        except Exception:
            logger.exception('Scheduled purge of officials contacts failed')
        finally:
            close_old_connections()
        time.sleep(interval_seconds)


def start_daily_scheduler():
    """Purge once a day from a background thread of the app itself (no cron, no extra container).

    Every web worker runs one; the purge is idempotent, so two workers doing it is harmless.
    """
    thread = threading.Thread(target=daily_loop, name='planning-purge', daemon=True)
    thread.start()
    return thread
