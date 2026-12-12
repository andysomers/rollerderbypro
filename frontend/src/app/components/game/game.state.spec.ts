import { GameState } from './game.state';
import { Game } from '../../models/game';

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

describe('GameState name cues', () => {
  const TEAM1 = {
    id: 1,
    leagueId: 1,
    displayName: 'Toaster City',
    nameCues: [{ name: 'Toaster', pronunciation: 'TOH-ster' }],
  };
  const TEAM2 = { id: 2, leagueId: 1, displayName: 'Street Cats' };
  const GAME = { teamId1: 1, teamId2: 2, nameCue1: 'Toaster' } as Game;

  function load(): GameState {
    return GameState.create()
      .withColors([PINK])
      .refresh([], [TEAM1, TEAM2], [], GAME, [], []);
  }

  it('shows the name cues in the title', () => {
    expect(load().gameTitle).toBe('Toaster City (Toaster) vs Street Cats');
  });

  it('does not save numbers or twice the same name cue', () => {
    expect(load().withNameCue2('Cats').canSave).toBe(true);
    expect(load().withNameCue2('Cats 2').canSave).toBe(false);
    expect(load().withNameCue2(' toaster').canSave).toBe(false);
  });

  it('only warns about colors', () => {
    const state = load().withNameCue2('Pink Cats');
    expect(state.canSave).toBe(true);
    expect(state.nameCueWarning('Pink Cats')).toContain('Pink');
    expect(state.nameCueWarning('Cats')).toBe('');
  });

  it('knows the pronunciation of the name cues of the team', () => {
    expect(load().pronunciation(TEAM1, 'toaster')).toBe('TOH-ster');
    expect(load().pronunciation(TEAM1, '')).toBeUndefined();
    expect(load().pronunciation(TEAM2, 'Cats')).toBeUndefined();
  });

  it('clears the name cue when another team is chosen', () => {
    expect(load().withTeam1(TEAM1).data.nameCue1).toBe('Toaster');
    expect(load().withTeam1(TEAM2).data.nameCue1).toBe('');
  });
});
