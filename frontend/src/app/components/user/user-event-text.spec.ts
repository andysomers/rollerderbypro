import {describeEvent} from './user-event-text';
import {UserEvent} from '../../models/user-event';

function event(action: UserEvent['action'], details: Record<string, unknown> = {}): UserEvent {
  return {id: 1, userId: 5, userName: 'jane', actorName: 'admin', action, details, createdAt: '2026-12-15T10:00:00Z'};
}

describe('describeEvent', () => {
  it('names what happened to the account', () => {
    expect(describeEvent(event('created'))).toBe('Account created on first sign-in');
    expect(describeEvent(event('disabled'))).toBe('Account disabled');
    expect(describeEvent(event('enabled'))).toBe('Account enabled');
    expect(describeEvent(event('deleted'))).toBe('Account deleted');
  });

  it('gives the reason when a sync with Keycloak disabled the account', () => {
    expect(describeEvent(event('keycloak-sync', {reason: 'Keycloak account no longer exists'}))).toBe(
      'Account disabled: keycloak account no longer exists'
    );
  });

  it('shows role and league changes as old → new', () => {
    const text = describeEvent(
      event('updated', {
        trainer: {from: false, to: true},
        tenants: {from: ['Home League'], to: ['Away League', 'Home League']},
        currentTenant: {from: 'Home League', to: null}
      })
    );
    expect(text).toBe('Trainer: no → yes; Leagues: Home League → Away League, Home League; Current league: Home League → none');
  });
});
