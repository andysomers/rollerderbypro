import { LeagueState } from './league.state';
import { Action } from '../../models/action';
import { League } from '../../models/league';
import { Team } from '../../models/team';
import { Tenant } from '../../models/tenant';

const league: League = { id: 1, displayName: 'Rose City', tenantId: 7 };
const team = (id: number, displayName: string): Team => ({ id, leagueId: 1, displayName });

describe('LeagueState', () => {
  describe('actions', () => {
    it('canEdit and canDelete come from the allowed actions, independently', () => {
      const edit = LeagueState.create().refresh(league, [], [Action.READ, Action.EDIT]);
      expect([edit.canEdit, edit.canDelete]).toEqual([true, false]);
      const del = LeagueState.create().refresh(league, [], [Action.DELETE]);
      expect([del.canEdit, del.canDelete]).toEqual([false, true]);
      const none = LeagueState.create().refresh(league, [], [Action.READ]);
      expect([none.canEdit, none.canDelete]).toEqual([false, false]);
    });
  });

  describe('refresh', () => {
    it('loads an existing league clean and valid', () => {
      const state = LeagueState.create().refresh(league, [], [Action.EDIT]);
      expect(state.data.displayName).toBe('Rose City');
      expect(state.data.tenantId).toBe(7);
      expect(state.data.dirty).toBe(false);
      expect(state.data.valid).toBe(true);
      expect(state.data.displayNameError).toBe('');
      expect(state.data.loading).toBe(false);
      expect(state.canSave).toBe(false);
    });

    it('sorts the teams by name', () => {
      const state = LeagueState.create().refresh(league, [team(1, 'Zebras'), team(2, 'Ants'), team(3, 'Moles')], []);
      expect(state.data.teams.map((t) => t.displayName)).toEqual(['Ants', 'Moles', 'Zebras']);
    });

    it('uses an empty name and no tenant for a new league, which cannot be saved yet', () => {
      const state = LeagueState.create().refresh(undefined, [], [Action.EDIT]);
      expect(state.data.displayName).toBe('');
      expect(state.data.tenantId).toBeNull();
      expect(state.data.valid).toBe(false);
      expect(state.canSave).toBe(false);
    });

    it('uses no tenant for a league that has none', () => {
      const state = LeagueState.create().refresh({ id: 2, displayName: 'Other' }, [], []);
      expect(state.data.tenantId).toBeNull();
    });

    it('discards edits when the data is reloaded', () => {
      const state = LeagueState.create().refresh(league, [], []).withDisplayName('Changed').refresh(league, [], []);
      expect(state.data.displayName).toBe('Rose City');
      expect(state.data.dirty).toBe(false);
    });
  });

  describe('validation', () => {
    const edited = (name: string) => LeagueState.create().refresh(league, [], [Action.EDIT]).withDisplayName(name);

    it('requires a name', () => {
      const state = edited('');
      expect(state.data.displayNameError).toBe('League name is required');
      expect(state.data.valid).toBe(false);
      expect(state.canSave).toBe(false);
    });

    it('requires at least 3 characters', () => {
      expect(edited('ab').data.displayNameError).toBe('League name must be at least 3 characters');
      expect(edited('ab').canSave).toBe(false);
    });

    it('accepts exactly 3 characters and can then be saved', () => {
      const state = edited('abc');
      expect(state.data.displayNameError).toBe('');
      expect(state.data.valid).toBe(true);
      expect(state.data.dirty).toBe(true);
      expect(state.canSave).toBe(true);
    });

    it('clears the error again once the name is fixed', () => {
      expect(edited('ab').withDisplayName('Abc').data.displayNameError).toBe('');
    });
  });

  it('changing the tenant marks the form dirty and keeps it saveable', () => {
    const state = LeagueState.create().refresh(league, [], [Action.EDIT]).withTenantId(9);
    expect(state.data.tenantId).toBe(9);
    expect(state.data.dirty).toBe(true);
    expect(state.canSave).toBe(true);
    expect(state.withTenantId(null).data.tenantId).toBeNull();
  });

  it('withTenants, withLoading and withQueryId set only their value', () => {
    const tenants: Tenant[] = [
      { id: 7, name: 'Tenant', shortName: 'T', description: '', primaryColor: '', secondaryColor: '', logoData: '' },
    ];
    const state = LeagueState.create().refresh(league, [], []).withTenants(tenants).withLoading(true).withQueryId(5);
    expect(state.data.tenants).toBe(tenants);
    expect(state.data.loading).toBe(true);
    expect(state.data.leagueId).toBe(5);
    expect(state.data.dirty).toBe(false);
    expect(state.data.displayName).toBe('Rose City');
  });
});
