import { GamesState } from './games.state';
import { Game } from '../../models/game';
import { League } from '../../models/league';
import { Team } from '../../models/team';

const leagues: League[] = [
  { id: 1, displayName: 'Rose City' },
  { id: 2, displayName: 'Harbor Hellions' },
];
const teams: Team[] = [
  { id: 10, leagueId: 1, displayName: 'Thorns' },
  { id: 20, leagueId: 2, displayName: 'Anchors' },
];

function game(id: number, startDate: Date | undefined, overrides: Partial<Game> = {}): Game {
  return {
    id,
    startDate,
    location: 'Hall',
    teamId1: 10,
    teamColor1: 'pink',
    teamId2: 20,
    teamColor2: 'black',
    isLive: false,
    isFinished: false,
    liveStreamUrl: '',
    tenantIds: [1],
    ...overrides,
  };
}

describe('GamesState', () => {
  it('starts loading, read-only and empty', () => {
    const state = GamesState.create();
    expect(state.data.loading).toBe(true);
    expect(state.data.canWrite).toBe(false);
    expect(state.data.filteredGameInfos).toEqual([]);
  });

  it('refresh stops loading and joins each game with its teams and their leagues', () => {
    const state = GamesState.create().refresh(leagues, teams, [game(1, new Date(2025, 0, 10))]);
    const info = state.data.filteredGameInfos[0];
    expect(state.data.loading).toBe(false);
    expect(info.team1?.displayName).toBe('Thorns');
    expect(info.team2?.displayName).toBe('Anchors');
    expect(info.league1?.displayName).toBe('Rose City');
    expect(info.league2?.displayName).toBe('Harbor Hellions');
    expect(info.displayName).toBe('Thorns vs Anchors');
    expect(info.startDate).toEqual(new Date(2025, 0, 10));
  });

  it('keeps a game whose team is unknown, without a league for it', () => {
    const state = GamesState.create().refresh(leagues, [teams[0]], [game(1, new Date(2025, 0, 10))]);
    const info = state.data.filteredGameInfos[0];
    expect(info.team1?.id).toBe(10);
    expect(info.team2).toBeUndefined();
    expect(info.league2).toBeUndefined();
  });

  describe('hasScore', () => {
    const scored = (score1?: number, score2?: number) =>
      GamesState.create()
        .refresh(leagues, teams, [game(1, undefined, { score1, score2 })])
        .data.filteredGameInfos[0].hasScore;

    it('is true when both scores are known, also for 0 - 0', () => {
      expect(scored(120, 98)).toBe(true);
      expect(scored(0, 0)).toBe(true);
    });

    it('is false when a score is missing', () => {
      expect(scored(undefined, undefined)).toBe(false);
      expect(scored(5, undefined)).toBe(false);
      expect(scored(undefined, 5)).toBe(false);
    });
  });

  describe('month grouping', () => {
    it('shows the month heading on the first game of each month only', () => {
      const games = [
        game(1, new Date(2025, 0, 10)),
        game(2, new Date(2025, 0, 20)),
        game(3, new Date(2025, 1, 1)),
        game(4, new Date(2026, 1, 1)),
      ];
      const state = GamesState.create().refresh(leagues, teams, games);
      expect(state.data.filteredGameInfos.map((i) => i.group)).toEqual([
        'January 2025',
        '',
        'February 2025',
        'February 2026',
      ]);
    });

    it('has no heading for games without a start date', () => {
      const state = GamesState.create().refresh(leagues, teams, [game(1, undefined), game(2, undefined)]);
      expect(state.data.filteredGameInfos.map((i) => i.group)).toEqual(['', '']);
    });

    it('repeats the heading when a month comes back after another one', () => {
      const games = [game(1, new Date(2025, 0, 10)), game(2, new Date(2025, 1, 1)), game(3, new Date(2025, 0, 20))];
      const state = GamesState.create().refresh(leagues, teams, games);
      expect(state.data.filteredGameInfos.map((i) => i.group)).toEqual(['January 2025', 'February 2025', 'January 2025']);
    });
  });

  describe('search', () => {
    const games = [
      game(1, new Date(2025, 0, 10)),
      game(2, new Date(2025, 0, 20), { teamId1: 20, teamId2: 10 }),
      game(3, new Date(2025, 1, 1), { teamId1: 20, teamId2: 20 }),
    ];
    const state = () => GamesState.create().refresh(leagues, teams, games);
    const ids = (s: GamesState) => s.data.filteredGameInfos.map((i) => i.game.id);

    it('shows every game when there is no search', () => {
      expect(ids(state())).toEqual([1, 2, 3]);
      expect(ids(state().withSearch(undefined))).toEqual([1, 2, 3]);
      expect(ids(state().withSearch(''))).toEqual([1, 2, 3]);
    });

    it('matches team names case-insensitively', () => {
      // "thorn" is in games 1 and 2, not in game 3 (Anchors v Anchors)
      expect(ids(state().withSearch('THORN'))).toEqual([1, 2]);
    });

    it('matches league names', () => {
      expect(ids(state().withSearch('harbor'))).toEqual([1, 2, 3]);
      expect(ids(state().withSearch('rose city'))).toEqual([1, 2]);
    });

    it('returns nothing when no game matches', () => {
      expect(ids(state().withSearch('zzz'))).toEqual([]);
    });

    it('drops the month headings while searching and brings them back when cleared', () => {
      const searching = state().withSearch('anchors');
      expect(searching.data.filteredGameInfos.map((i) => i.group)).toEqual([undefined, undefined, undefined]);
      const cleared = searching.withSearch('');
      expect(cleared.data.filteredGameInfos.map((i) => i.group)).toEqual(['January 2025', '', 'February 2025']);
    });

    it('keeps the search when the games are reloaded', () => {
      const reloaded = state().withSearch('thorn').refresh(leagues, teams, games.slice(1));
      expect(ids(reloaded)).toEqual([2]);
    });
  });

  it('withLoading and withCanWrite change only their flag', () => {
    const state = GamesState.create().refresh(leagues, teams, [game(1, undefined)]);
    const next = state.withLoading(true).withCanWrite(true);
    expect(next.data.loading).toBe(true);
    expect(next.data.canWrite).toBe(true);
    expect(next.data.filteredGameInfos).toHaveLength(1);
    expect(state.data.canWrite).toBe(false);
  });
});
