import {UserEvent} from '../../models/user-event';

const LABELS: Record<string, string> = {
  displayName: 'Derby name',
  skater: 'Skater',
  contactSafe: 'Contact safe',
  trainer: 'Trainer',
  bench: 'Bench crew',
  tenants: 'Leagues',
  currentTenant: 'Current league'
};

function show(value: unknown): string {
  if (Array.isArray(value)) {
    return value.length ? value.join(', ') : 'none';
  }
  if (typeof value === 'boolean') {
    return value ? 'yes' : 'no';
  }
  return value === null || value === undefined || value === '' ? 'none' : String(value);
}

/** One line for the history of a user: what happened, e.g. "Trainer: no → yes". */
export function describeEvent(event: UserEvent): string {
  switch (event.action) {
    case 'created':
      return 'Account created on first sign-in';
    case 'disabled':
      return 'Account disabled';
    case 'enabled':
      return 'Account enabled';
    case 'deleted':
      return 'Account deleted';
    case 'keycloak-sync':
      return 'Account disabled: ' + show(event.details['reason']).toLowerCase();
    default:
      return Object.entries(event.details)
        .map(([key, change]) => {
          const {from, to} = change as {from: unknown; to: unknown};
          return `${LABELS[key] ?? key}: ${show(from)} → ${show(to)}`;
        })
        .join('; ');
  }
}
