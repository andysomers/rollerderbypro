from django.core.management.base import BaseCommand

from apps.planning.purge import purge_expired_contacts


class Command(BaseCommand):
    help = "Remove officials' email addresses from events that ended more than their retention weeks ago (run daily)."

    def add_arguments(self, parser):
        parser.add_argument('--dry-run', action='store_true', help='Only count what would be removed.')

    def handle(self, *args, **options):
        count = purge_expired_contacts(dry_run=options['dry_run'])
        self.stdout.write(f'{"Would remove" if options["dry_run"] else "Removed"} {count} email address(es).')
