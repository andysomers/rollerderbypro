import { TeamState } from './team.state';
import { Action } from '../../models/action';
import { League } from '../../models/league';
import { Team } from '../../models/team';
import { Skater } from '../../models/skater';

const league: League = { id: 1, displayName: 'Rose City' };
const team: Team = { id: 10, leagueId: 1, displayName: 'Thorns' };

function skater(id: number, derbyName: string, derbyNumber: string, opts: Partial<Skater> = {}): Skater {
  return {
    id,
    teamId: 10,
    derbyName,
    derbyNumber,
    isActive: true,
    isJammer: false,
    isCaptain: false,
    isPivot: false,
    ...opts,
  };
}

const skaters = (): Skater[] => [
  skater(3, 'Quick Kate', '7', { isJammer: true }),
  skater(1, 'Rosie', '12', { isCaptain: true }),
  skater(2, 'Retired Rita', '3', { isActive: false }),
  skater(4, 'Tank', '1'),
];
const names = (s: TeamState) => s.data.filteredSkaters.map((x) => x.derbyName);

describe('skaters TeamState', () => {
  it('canEdit comes from the allowed actions', () => {
    expect(TeamState.create().refresh(league, team, [], [Action.EDIT]).canEdit).toBe(true);
    expect(TeamState.create().refresh(league, team, [], [Action.READ, Action.DELETE]).canEdit).toBe(false);
  });

  it('refresh stops loading and shows the active skaters ordered by number text', () => {
    // numbers are compared as text: '1' < '12' < '3' < '7'
    const state = TeamState.create().refresh(league, team, skaters(), []);
    expect(state.data.loading).toBe(false);
    expect(names(state)).toEqual(['Tank', 'Rosie', 'Quick Kate']);
  });

  it('lists the inactive skaters separately', () => {
    const state = TeamState.create().refresh(league, team, skaters(), []);
    expect(state.inactiveSkaters.map((s) => s.derbyName)).toEqual(['Retired Rita']);
  });

  it('shows inactive skaters in the list once they are requested', () => {
    const state = TeamState.create().refresh(league, team, skaters(), []).withShowInactiveSkaters(true);
    expect(names(state)).toEqual(['Tank', 'Rosie', 'Retired Rita', 'Quick Kate']);
    expect(names(state.withShowInactiveSkaters(false))).toEqual(['Tank', 'Rosie', 'Quick Kate']);
  });

  describe('search', () => {
    const state = () => TeamState.create().refresh(league, team, skaters(), []);

    it('matches the derby name case-insensitively', () => {
      expect(names(state().withSearch('QUICK'))).toEqual(['Quick Kate']);
    });

    it('matches the derby number', () => {
      expect(names(state().withSearch('12'))).toEqual(['Rosie']);
    });

    it('matches the words Jammer and Captain for flagged skaters', () => {
      expect(names(state().withSearch('jammer'))).toEqual(['Quick Kate']);
      expect(names(state().withSearch('captain'))).toEqual(['Rosie']);
    });

    it('does not find inactive skaters unless they are shown', () => {
      expect(names(state().withSearch('rita'))).toEqual([]);
      expect(names(state().withShowInactiveSkaters(true).withSearch('rita'))).toEqual(['Retired Rita']);
    });

    it('shows all active skaters again when the search is cleared', () => {
      expect(names(state().withSearch('tank').withSearch(''))).toHaveLength(3);
      expect(names(state().withSearch('tank').withSearch(undefined))).toHaveLength(3);
    });

    it('is kept when the skaters are reloaded', () => {
      const reloaded = state().withSearch('tank').refresh(league, team, skaters(), []);
      expect(names(reloaded)).toEqual(['Tank']);
    });
  });

  it('withQueryIds and withLoading set only their values', () => {
    const state = TeamState.create().refresh(league, team, skaters(), []).withQueryIds(1, 10).withLoading(true);
    expect([state.data.leagueId, state.data.teamId, state.data.loading]).toEqual([1, 10, true]);
    expect(names(state)).toHaveLength(3);
  });
});
