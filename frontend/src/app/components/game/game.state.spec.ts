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
        undefined,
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
        undefined,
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
