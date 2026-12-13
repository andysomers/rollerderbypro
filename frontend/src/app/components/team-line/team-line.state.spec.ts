import { TeamLineState } from './team-line.state';
import { Action } from '../../models/action';
import { League } from '../../models/league';
import { Team } from '../../models/team';
import { TeamLine } from '../../models/team-line';

const league: League = { id: 1, displayName: 'Rose City' };
const team: Team = { id: 10, leagueId: 1, displayName: 'Thorns' };
const line: TeamLine = { id: 100, teamId: 10, displayName: 'Line A', isActive: false };

describe('TeamLineState', () => {
  it('canEdit and canDelete come from the allowed actions, independently', () => {
    const edit = TeamLineState.create().refresh(league, team, line, [Action.EDIT]);
    expect([edit.canEdit, edit.canDelete]).toEqual([true, false]);
    const del = TeamLineState.create().refresh(league, team, line, [Action.DELETE]);
    expect([del.canEdit, del.canDelete]).toEqual([false, true]);
    const none = TeamLineState.create().refresh(league, team, line, [Action.READ]);
    expect([none.canEdit, none.canDelete]).toEqual([false, false]);
  });

  it('refresh loads an existing line with its name and active flag, clean and valid', () => {
    const state = TeamLineState.create().refresh(league, team, line, [Action.EDIT]);
    expect(state.data.displayName).toBe('Line A');
    expect(state.data.isActive).toBe(false);
    expect(state.data.dirty).toBe(false);
    expect(state.data.valid).toBe(true);
    expect(state.data.loading).toBe(false);
    expect(state.canSave).toBe(false);
  });

  it('a new line starts active with an empty name that cannot be saved', () => {
    const state = TeamLineState.create().refresh(league, team, undefined, [Action.EDIT]);
    expect(state.data.isActive).toBe(true);
    expect(state.data.displayName).toBe('');
    expect(state.data.valid).toBe(false);
    expect(state.canSave).toBe(false);
  });

  describe('validation', () => {
    const edited = (name: string) =>
      TeamLineState.create().refresh(league, team, line, [Action.EDIT]).withDisplayName(name);

    it('rejects an empty name and a name shorter than 3 characters', () => {
      for (const name of ['', 'ab']) {
        const state = edited(name);
        expect(state.data.displayNameError).not.toBe('');
        expect(state.data.valid).toBe(false);
        expect(state.canSave).toBe(false);
      }
    });

    it('tells an empty name apart from a too short one', () => {
      expect(edited('').data.displayNameError).not.toBe(edited('ab').data.displayNameError);
    });

    it('accepts a name of 3 characters and allows saving', () => {
      const state = edited('abc');
      expect(state.data.displayNameError).toBe('');
      expect(state.data.dirty).toBe(true);
      expect(state.canSave).toBe(true);
    });
  });

  it('changing the active flag marks the form dirty without touching the name check', () => {
    const state = TeamLineState.create().refresh(league, team, line, [Action.EDIT]).withIsActive(true);
    expect(state.data.isActive).toBe(true);
    expect(state.data.dirty).toBe(true);
    expect(state.canSave).toBe(true);
  });

  it('an invalid name still blocks the save after changing the active flag', () => {
    const state = TeamLineState.create()
      .refresh(league, team, line, [Action.EDIT])
      .withDisplayName('ab')
      .withIsActive(true);
    expect(state.canSave).toBe(false);
  });

  it('withQueryIds and withLoading set only their values', () => {
    const state = TeamLineState.create().refresh(league, team, line, []).withQueryIds(1, 10, 100).withLoading(true);
    expect([state.data.leagueId, state.data.teamId, state.data.lineId, state.data.loading]).toEqual([1, 10, 100, true]);
    expect(state.data.displayName).toBe('Line A');
  });
});
