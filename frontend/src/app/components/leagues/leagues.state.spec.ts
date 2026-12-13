import { LeaguesState } from './leagues.state';
import { League } from '../../models/league';

const leagues = (): League[] => [
  { id: 1, displayName: 'Zebra Rollers' },
  { id: 2, displayName: 'Alpine Derby' },
  { id: 3, displayName: 'Mid Rollers' },
];
const names = (s: LeaguesState) => s.data.filteredLeagues.map((l) => l.displayName);

describe('LeaguesState', () => {
  it('starts loading with nothing selected and no write access', () => {
    const state = LeaguesState.create();
    expect(state.data.loading).toBe(true);
    expect(state.data.canWrite).toBe(false);
    expect(state.data.currentTenantId).toBeNull();
  });

  it('refresh stops loading and lists the leagues sorted by name', () => {
    const state = LeaguesState.create().refresh(leagues());
    expect(state.data.loading).toBe(false);
    expect(names(state)).toEqual(['Alpine Derby', 'Mid Rollers', 'Zebra Rollers']);
  });

  it('search matches the league name case-insensitively', () => {
    const state = LeaguesState.create().refresh(leagues());
    expect(names(state.withSearch('ROLLERS'))).toEqual(['Mid Rollers', 'Zebra Rollers']);
    expect(names(state.withSearch('alp'))).toEqual(['Alpine Derby']);
  });

  it('shows everything for an empty or cleared search and nothing for a miss', () => {
    const state = LeaguesState.create().refresh(leagues());
    expect(names(state.withSearch(''))).toHaveLength(3);
    expect(names(state.withSearch('x').withSearch(undefined))).toHaveLength(3);
    expect(names(state.withSearch('nothing'))).toEqual([]);
  });

  it('applies the active search to leagues that are loaded afterwards', () => {
    const state = LeaguesState.create().withSearch('alp').refresh(leagues());
    expect(names(state)).toEqual(['Alpine Derby']);
  });

  it('withCanWrite, withLoading and withCurrentTenantId set only their value', () => {
    const state = LeaguesState.create().refresh(leagues());
    const next = state.withCanWrite(true).withLoading(true).withCurrentTenantId(4);
    expect(next.data.canWrite).toBe(true);
    expect(next.data.loading).toBe(true);
    expect(next.data.currentTenantId).toBe(4);
    expect(next.data.filteredLeagues).toHaveLength(3);
    expect(state.data.currentTenantId).toBeNull();
  });
});
