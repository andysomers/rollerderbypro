import { TeamLinesState } from './team-lines.state';
import { Action } from '../../models/action';
import { League } from '../../models/league';
import { Team } from '../../models/team';
import { TeamLine } from '../../models/team-line';

const league: League = { id: 1, displayName: 'Rose City' };
const team: Team = { id: 10, leagueId: 1, displayName: 'Thorns' };
const lines = (): TeamLine[] => [
  { id: 3, teamId: 10, displayName: 'Old B', isActive: false },
  { id: 2, teamId: 10, displayName: 'Line B', isActive: true },
  { id: 1, teamId: 10, displayName: 'Line A', isActive: true },
  { id: 4, teamId: 10, displayName: 'Old A', isActive: false },
];
const names = (s: TeamLinesState) => s.filteredLines.map((l) => l.displayName);

describe('TeamLinesState', () => {
  it('canEdit and canDelete come from the allowed actions, independently', () => {
    const edit = TeamLinesState.create().refresh(league, team, [], [Action.EDIT]);
    expect([edit.canEdit, edit.canDelete]).toEqual([true, false]);
    const del = TeamLinesState.create().refresh(league, team, [], [Action.DELETE]);
    expect([del.canEdit, del.canDelete]).toEqual([false, true]);
  });

  it('refresh stops loading and sorts active lines first, each group by name', () => {
    const state = TeamLinesState.create().refresh(league, team, lines(), []);
    expect(state.data.loading).toBe(false);
    expect(state.data.lines.map((l) => l.displayName)).toEqual(['Line A', 'Line B', 'Old A', 'Old B']);
  });

  it('shows only active lines by default and counts the inactive ones', () => {
    const state = TeamLinesState.create().refresh(league, team, lines(), []);
    expect(names(state)).toEqual(['Line A', 'Line B']);
    expect(state.inactiveLines.map((l) => l.displayName)).toEqual(['Old A', 'Old B']);
  });

  it('shows inactive lines after the active ones when they are requested before loading', () => {
    const state = TeamLinesState.create().withShowInactiveLines(true).refresh(league, team, lines(), []);
    expect(names(state)).toEqual(['Line A', 'Line B', 'Old A', 'Old B']);
  });

  it('shows the inactive lines once they are requested after loading, and hides them again', () => {
    const state = TeamLinesState.create().refresh(league, team, lines(), []);
    const shown = state.withShowInactiveLines(true);
    expect(names(shown)).toEqual(['Line A', 'Line B', 'Old A', 'Old B']);
    expect(names(shown.withShowInactiveLines(false))).toEqual(['Line A', 'Line B']);
  });

  it('search matches the line name case-insensitively among the shown lines', () => {
    const state = TeamLinesState.create().refresh(league, team, lines(), []);
    expect(names(state.withSearch('LINE b'))).toEqual(['Line B']);
    expect(names(state.withSearch('line'))).toEqual(['Line A', 'Line B']);
    expect(names(state.withSearch('zzz'))).toEqual([]);
  });

  it('the first search already includes matching inactive lines and keeps them shown', () => {
    const state = TeamLinesState.create().refresh(league, team, lines(), []).withSearch('old');
    expect(names(state)).toEqual(['Old A', 'Old B']);
    expect(state.data.showInactiveLines).toBe(true);
  });

  it('has no inactive lines to offer when all are active', () => {
    const state = TeamLinesState.create().refresh(league, team, [lines()[1]], []);
    expect(state.inactiveLines).toEqual([]);
  });

  it('withQueryIds and withLoading set only their values', () => {
    const state = TeamLinesState.create().refresh(league, team, lines(), []).withQueryIds(1, 10).withLoading(true);
    expect([state.data.leagueId, state.data.teamId, state.data.loading]).toEqual([1, 10, true]);
    expect(names(state)).toEqual(['Line A', 'Line B']);
  });
});
