"""Writing parsed sheet rows into the planning tables. Repeatable: new rows are added, existing ones updated, hand edits kept."""
from django.db import transaction

from .purge import contacts_expired
from .models import MAX_CHARTER_SKATERS, Charter, CharterSkater, Official, OfficialApplication

IMPORTED_FIELDS = ('pronouns', 'league_name', 'cv_url')


@transaction.atomic
def import_officials(tenant, event, parsed):
    """Add new officials, update existing ones (matched by derby name) without touching hand-edited fields, and record applications."""
    keep_email = not contacts_expired(event)
    summary = {'officialsCreated': 0, 'officialsUpdated': 0, 'applicationsCreated': 0, 'applicationsUpdated': 0, 'cvTextOnly': []}
    for item in parsed:
        pool = Official.objects.filter(tenant=tenant)
        official = pool.filter(sheet_name__iexact=item['derby_name']).first() or pool.filter(derby_name__iexact=item['derby_name']).first()
        if official is not None and not official.sheet_name:
            official.sheet_name = item['derby_name']
            official.save(update_fields=['sheet_name'])
        if official is None:
            official = Official.objects.create(
                tenant=tenant, derby_name=item['derby_name'], sheet_name=item['derby_name'], pronouns=item['pronouns'], league_name=item['league_name'], cv_url=item['cv_url'])
            summary['officialsCreated'] += 1
        else:
            changed = []
            for field in IMPORTED_FIELDS:
                value = item[field]
                # An empty answer never erases what is known, and fields edited by hand are protected.
                if value and field not in official.manual_fields and getattr(official, field) != value:
                    setattr(official, field, value)
                    changed.append(field)
            if changed:
                official.save(update_fields=changed)
                summary['officialsUpdated'] += 1
        if item['cv_text'] and not item['cv_url']:
            summary['cvTextOnly'].append(item['derby_name'])
        application, created = OfficialApplication.objects.update_or_create(
            event=event, official=official,
            defaults={
                'applies_so': item['applies_so'], 'applies_nso': item['applies_nso'], 'positions': item['positions'],
                'remarks': item['remarks'], 'email': item['email'] if keep_email else '',
            })
        summary['applicationsCreated' if created else 'applicationsUpdated'] += 1
    return summary


@transaction.atomic
def import_rosters(event, parsed):
    """Add the sheet's teams as charters and their new skaters (up to 20); existing charters and skaters are left as they are."""
    summary = {'chartersCreated': 0, 'skatersAdded': 0, 'skatersSkipped': []}
    for item in parsed:
        charter = Charter.objects.filter(event=event, team_name__iexact=item['team_name']).first()
        if charter is None:
            charter = Charter.objects.create(event=event, team_name=item['team_name'], league_name=item['league_name'])
            summary['chartersCreated'] += 1
        known = {s.derby_name.lower() for s in charter.skaters.all()}
        count = charter.skaters.count()
        for skater in item['skaters']:
            if skater['derby_name'].lower() in known:
                continue
            if count >= MAX_CHARTER_SKATERS:
                summary['skatersSkipped'].append(f'{item["team_name"]}: {skater["derby_name"]}')
                continue
            CharterSkater.objects.create(charter=charter, **skater)
            known.add(skater['derby_name'].lower())
            count += 1
            summary['skatersAdded'] += 1
    return summary
