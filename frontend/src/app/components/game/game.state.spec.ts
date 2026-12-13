import { GameState } from './game.state';
import { Game } from '../../models/game';
import { Action } from '../../models/action';
import { League } from '../../models/league';
import { Team } from '../../models/team';

const PINK = { code: 'pink', name: 'Pink', hex: '#ff77cc' };
const BLACK = { code: 'black', name: 'Black', hex: '#000000' };
const CHARCOAL = { code: 'charcoal', name: 'Charcoal', hex: '#36454f' };

describe('GameState colors', () => {
  it('selects the colors of the game from the list, sorted by name', () => {
    const state = GameState.create()
      .withColors([PINK, BLACK])
      .refresh(
        [],
        [],
        [],
        {
          teamColor1: 'pink',
          teamColorName1: 'Pink',
          teamColorHex1: '#ff77cc',
          teamColor2: '',
        } as Game,
        [],
        [],
      );
    expect(state.data.colors).toEqual([BLACK, PINK]);
    expect(state.data.color1).toBe(PINK);
    expect(state.data.color2).toBeUndefined();
  });

  it('keeps the colors of the game when they were deleted or changed in the list', () => {
    const state = GameState.create()
      .withColors([{ ...BLACK, hex: '#111111' }])
      .refresh(
        [],
        [],
        [],
        {
          teamColor1: 'charcoal',
          teamColorName1: 'Charcoal',
          teamColorHex1: '#36454f',
          teamColor2: 'black',
          teamColorName2: 'Black',
          teamColorHex2: '#000000',
        } as Game,
        [],
        [],
      );
    expect(state.data.color1).toEqual(CHARCOAL);
    expect(state.data.color2).toEqual(BLACK);
    expect(state.data.colors.length).toBe(1);
  });

  it('adds a new color for both teams', () => {
    const state = GameState.create()
      .withColors([PINK, BLACK])
      .withColor1(CHARCOAL);
    expect(state.data.color1).toBe(CHARCOAL);
    expect(state.data.colors).toEqual([BLACK, CHARCOAL, PINK]);
    expect(state.canSave).toBe(true);
    expect(state.withColor2(CHARCOAL).data.colors.length).toBe(3);
  });
});

const LEAGUE_A: League = { id: 1, displayName: 'League A' };
const LEAGUE_B: League = { id: 2, displayName: 'League B' };
const TEAM_A1: Team = { id: 11, leagueId: 1, displayName: 'Alpha' };
const TEAM_B1: Team = { id: 21, leagueId: 2, displayName: 'Bravo' };
const TEAM_B2: Team = { id: 22, leagueId: 2, displayName: 'Charlie' };

function existingGame(overrides: Partial<Game> = {}): Game {
  return {
    id: 71,
    location: 'Arena',
    teamId1: 11,
    teamColor1: 'pink',
    teamId2: 21,
    teamColor2: 'black',
    isLive: false,
    isFinished: false,
    liveStreamUrl: '',
    tenantIds: [1],
    ...overrides,
  };
}

function loaded(game: Game | undefined = existingGame(), actions: Action[] = []) {
  return GameState.create().refresh(
    [LEAGUE_A, LEAGUE_B],
    [TEAM_A1, TEAM_B1, TEAM_B2],
    [],
    game,
    [],
    actions,
  );
}

describe('GameState permissions', () => {
  it('allows editing only with the edit action', () => {
    expect(loaded(undefined, [Action.EDIT]).canEdit).toBe(true);
    expect(loaded(undefined, [Action.READ]).canEdit).toBe(false);
    expect(loaded(undefined, []).canEdit).toBe(false);
  });

  it('allows deleting only with the delete action', () => {
    expect(loaded(undefined, [Action.DELETE]).canDelete).toBe(true);
    expect(loaded(undefined, [Action.EDIT]).canDelete).toBe(false);
    expect(loaded(undefined, []).canDelete).toBe(false);
  });

  it('keeps edit and delete independent of each other', () => {
    const state = loaded(undefined, [Action.EDIT, Action.DELETE]);
    expect(state.canEdit).toBe(true);
    expect(state.canDelete).toBe(true);
  });
});

describe('GameState title', () => {
  it('names a new game "New Game"', () => {
    expect(GameState.create().gameTitle).toBe('New Game');
    expect(
      GameState.create().refresh([LEAGUE_A], [TEAM_A1], [], undefined, [], [])
        .gameTitle,
    ).toBe('New Game');
  });

  it('names a loaded game "A vs B" after its teams', () => {
    expect(loaded().gameTitle).toBe('Alpha vs Bravo');
  });

  it('falls back to "New Game" when a team of the game is not in the list', () => {
    const state = GameState.create().refresh(
      [LEAGUE_A],
      [TEAM_A1],
      [],
      existingGame(),
      [],
      [],
    );
    expect(state.gameTitle).toBe('New Game');
  });
});

describe('GameState canSave', () => {
  it('is false until something was changed', () => {
    expect(loaded().canSave).toBe(false);
  });

  it('is true after a valid change', () => {
    expect(loaded().withLocation('Other arena').canSave).toBe(true);
  });

  it('is false when the change is invalid', () => {
    expect(loaded().withLocation('x'.repeat(129)).canSave).toBe(false);
  });

  it('is true after only the tenants changed, and false again when restored', () => {
    const changed = loaded().withTenantToggle(2, true);
    expect(changed.tenantsDirty).toBe(true);
    expect(changed.canSave).toBe(true);
    const restored = changed.withTenantToggle(2, false);
    expect(restored.tenantsDirty).toBe(false);
    expect(restored.canSave).toBe(false);
  });
});

describe('GameState league and team selection', () => {
  const withTeams = GameState.create().refresh(
    [LEAGUE_A, LEAGUE_B],
    [TEAM_A1, TEAM_B1, TEAM_B2],
    [],
    undefined,
    [],
    [],
  );

  it('selects the only team of the chosen league', () => {
    const state = withTeams.withLeague1(LEAGUE_A);
    expect(state.data.teams1).toEqual([TEAM_A1]);
    expect(state.data.team1).toBe(TEAM_A1);
  });

  it('leaves the team open when the chosen league has several', () => {
    const state = withTeams.withLeague2(LEAGUE_B);
    expect(state.data.teams2).toEqual([TEAM_B1, TEAM_B2]);
    expect(state.data.team2).toBeUndefined();
  });

  it('keeps the chosen team when its league is selected again', () => {
    const state = withTeams.withLeague2(LEAGUE_B).withTeam2(TEAM_B2);
    expect(state.withLeague2(LEAGUE_B).data.team2).toBe(TEAM_B2);
  });

  it('clears the team and the team list when the league is cleared', () => {
    const state = withTeams.withLeague1(LEAGUE_A).withLeague1(undefined);
    expect(state.data.teams1).toEqual([]);
    expect(state.data.team1).toBeUndefined();
  });

  it('drops a team that is not in the newly chosen league', () => {
    const state = withTeams
      .withLeague2(LEAGUE_B)
      .withTeam2(TEAM_B2)
      .withLeague2(LEAGUE_A);
    expect(state.data.team2).toBe(TEAM_A1); // the only team of league A
    expect(state.data.teams2).toEqual([TEAM_A1]);
  });
});

describe('GameState validation', () => {
  it('accepts a location of exactly 128 characters', () => {
    const state = loaded().withLocation('x'.repeat(128));
    expect(state.data.locationError).toBe('');
    expect(state.data.valid).toBe(true);
  });

  it('rejects a location of 129 characters', () => {
    const state = loaded().withLocation('x'.repeat(129));
    expect(state.data.locationError).toBe(
      'Location must be 128 characters or less',
    );
    expect(state.data.valid).toBe(false);
  });

  it('accepts an empty live stream URL', () => {
    const state = loaded().withLiveStreamUrl('');
    expect(state.data.liveStreamUrlError).toBe('');
    expect(state.data.valid).toBe(true);
  });

  it('accepts a live stream URL of exactly 255 characters', () => {
    const url = 'https://a.' + 'x'.repeat(245); // 10 + 245 = 255
    expect(url.length).toBe(255);
    const state = loaded().withLiveStreamUrl(url);
    expect(state.data.liveStreamUrlError).toBe('');
    expect(state.data.valid).toBe(true);
  });

  it('rejects a live stream URL of 256 characters', () => {
    const url = 'https://a.' + 'x'.repeat(246);
    expect(url.length).toBe(256);
    const state = loaded().withLiveStreamUrl(url);
    expect(state.data.liveStreamUrlError).toBe(
      'Live Stream URL must be 255 characters or less',
    );
    expect(state.data.valid).toBe(false);
  });

  it('rejects a live stream URL that does not start with https://', () => {
    const state = loaded().withLiveStreamUrl('http://example.com/live');
    expect(state.data.liveStreamUrlError).toBe(
      'Live Stream URL must start with https://',
    );
    expect(state.data.valid).toBe(false);
  });

  it('rejects a live stream URL without a domain', () => {
    const state = loaded().withLiveStreamUrl('https://localhost');
    expect(state.data.liveStreamUrlError).toBe(
      'Live Stream URL must contain a domain',
    );
    expect(state.data.valid).toBe(false);
  });

  it('rejects a live stream URL with a space', () => {
    const state = loaded().withLiveStreamUrl('https://example.com/my live');
    expect(state.data.liveStreamUrlError).toBe(
      'Live Stream URL must not contain spaces',
    );
    expect(state.data.valid).toBe(false);
  });

  it('accepts a valid live stream URL and clears an earlier error', () => {
    const state = loaded()
      .withLiveStreamUrl('http://example.com')
      .withLiveStreamUrl('https://example.com/live');
    expect(state.data.liveStreamUrlError).toBe('');
    expect(state.data.valid).toBe(true);
  });
});
