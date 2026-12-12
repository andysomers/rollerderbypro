import { TeamState } from './team.state';
import { Action } from '../../models/action';
import { League } from '../../models/league';
import { Team } from '../../models/team';

const league: League = { id: 1, displayName: 'Rose City' };
const team: Team = { id: 10, leagueId: 1, displayName: 'Thorns' };

describe('TeamState', () => {
  it('canEdit and canDelete come from the allowed actions, independently', () => {
    const edit = TeamState.create().refresh(league, team, [Action.EDIT]);
    expect([edit.canEdit, edit.canDelete]).toEqual([true, false]);
    const del = TeamState.create().refresh(league, team, [Action.READ, Action.DELETE]);
    expect([del.canEdit, del.canDelete]).toEqual([false, true]);
    const none = TeamState.create().refresh(league, team, []);
    expect([none.canEdit, none.canDelete]).toEqual([false, false]);
  });

  it('refresh loads an existing team clean, valid and not saveable', () => {
    const state = TeamState.create().refresh(league, team, [Action.EDIT]);
    expect(state.data.displayName).toBe('Thorns');
    expect(state.data.loading).toBe(false);
    expect(state.data.dirty).toBe(false);
    expect(state.data.valid).toBe(true);
    expect(state.canSave).toBe(false);
  });

  it('refresh of a new team starts with an empty name that cannot be saved', () => {
    const state = TeamState.create().refresh(league, undefined, [Action.EDIT]);
    expect(state.data.displayName).toBe('');
    expect(state.data.valid).toBe(false);
    expect(state.canSave).toBe(false);
  });

  describe('validation', () => {
    const edited = (name: string) => TeamState.create().refresh(league, team, [Action.EDIT]).withDisplayName(name);

    it('requires a name', () => {
      const state = edited('');
      expect(state.data.displayNameError).toBe('Team name is required');
      expect(state.canSave).toBe(false);
    });

    it('requires at least 3 characters', () => {
      const state = edited('ab');
      expect(state.data.displayNameError).toBe('Team name must be at least 3 characters');
      expect(state.canSave).toBe(false);
    });

    it('allows saving a valid changed name', () => {
      const state = edited('Abc');
      expect(state.data.displayNameError).toBe('');
      expect(state.data.dirty).toBe(true);
      expect(state.canSave).toBe(true);
    });

    it('stops allowing the save again when the name is made invalid', () => {
      expect(edited('Abc').withDisplayName('Ab').canSave).toBe(false);
    });
  });

  it('withQueryIds and withLoading set only their values', () => {
    const state = TeamState.create().refresh(league, team, []).withQueryIds(1, 10).withLoading(true);
    expect([state.data.leagueId, state.data.teamId, state.data.loading]).toEqual([1, 10, true]);
    expect(state.data.displayName).toBe('Thorns');
    expect(state.data.dirty).toBe(false);
  });
});
