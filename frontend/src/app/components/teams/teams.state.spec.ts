import { TeamsState } from './teams.state';
import { League } from '../../models/league';
import { Team } from '../../models/team';

const leagues: League[] = [
  { id: 1, displayName: 'Rose City' },
  { id: 2, displayName: 'Harbor Hellions' },
];
const teams: Team[] = [
  { id: 10, leagueId: 1, displayName: 'Thorns' },
  { id: 11, leagueId: 1, displayName: 'Bloom' },
  { id: 20, leagueId: 2, displayName: 'Anchors' },
];
const names = (s: TeamsState) => s.data.filteredTeamInfos.map((i) => i.team.displayName);

describe('TeamsState', () => {
  it('starts loading and empty', () => {
    const state = TeamsState.create();
    expect(state.data.loading).toBe(true);
    expect(state.data.teamInfos).toEqual([]);
  });

  it('refresh stops loading and attaches the league of each team', () => {
    const state = TeamsState.create().refresh(leagues, teams);
    expect(state.data.loading).toBe(false);
    const info = state.data.teamInfos.find((i) => i.team.id === 20)!;
    expect(info.league?.displayName).toBe('Harbor Hellions');
  });

  it('sorts by league name, then team name', () => {
    // Harbor Hellions < Rose City; within Rose City: Bloom < Thorns
    const state = TeamsState.create().refresh(leagues, teams);
    expect(names(state)).toEqual(['Anchors', 'Bloom', 'Thorns']);
  });

  it('keeps a team whose league is unknown, without a league', () => {
    const state = TeamsState.create().refresh([], [teams[0]]);
    expect(state.data.teamInfos).toHaveLength(1);
    expect(state.data.teamInfos[0].league).toBeUndefined();
  });

  it('search matches team and league names case-insensitively', () => {
    const state = TeamsState.create().refresh(leagues, teams);
    expect(names(state.withSearch('THORN'))).toEqual(['Thorns']);
    expect(names(state.withSearch('rose'))).toEqual(['Bloom', 'Thorns']);
    expect(names(state.withSearch('harbor'))).toEqual(['Anchors']);
  });

  it('shows all teams for an empty search and none for a miss', () => {
    const state = TeamsState.create().refresh(leagues, teams);
    expect(names(state.withSearch(''))).toHaveLength(3);
    expect(names(state.withSearch(undefined))).toHaveLength(3);
    expect(names(state.withSearch('zzz'))).toEqual([]);
  });

  it('applies the search to teams loaded afterwards', () => {
    expect(names(TeamsState.create().withSearch('anch').refresh(leagues, teams))).toEqual(['Anchors']);
  });

  it('withLoading changes only the loading flag', () => {
    const state = TeamsState.create().refresh(leagues, teams).withLoading(true);
    expect(state.data.loading).toBe(true);
    expect(state.data.filteredTeamInfos).toHaveLength(3);
  });
});
