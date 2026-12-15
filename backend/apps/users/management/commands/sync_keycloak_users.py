from django.core.management.base import BaseCommand, CommandError

from apps.authentication import keycloak_admin
from apps.users import services


class Command(BaseCommand):
    help = (
        'Disable the app accounts whose Keycloak account was deleted or disabled. '
        'With --delete they are deleted instead (permanent, including their course and test results).'
    )

    def add_arguments(self, parser):
        parser.add_argument('--delete', action='store_true', help='delete accounts whose Keycloak account no longer exists')

    def handle(self, *args, **options):
        if not keycloak_admin.is_configured():
            raise CommandError('KEYCLOAK_ADMIN_CLIENT_SECRET is not set')
        try:
            summary = services.sync_from_keycloak(delete_missing=options['delete'])
        except services.UserActionError as exc:
            raise CommandError(str(exc)) from exc
        self.stdout.write(f"Disabled {len(summary['disabled'])}, deleted {len(summary['deleted'])}")
