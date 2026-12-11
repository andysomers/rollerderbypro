import { ColorTools } from './color.tools';

const SURFACE = '#1f252a';
const ORIGINAL = [
  '#000000',
  '#3333ff',
  '#aa5500',
  '#55aa00',
  '#ffa500',
  '#ff77cc',
  '#990099',
  '#cc0000',
  '#ffffff',
  '#eeee00',
];
const DARK = [
  '#000000',
  '#36454f',
  '#0a0a0a',
  '#1f252a',
  '#000080',
  '#2b0000',
  '#003300',
];

describe('ColorTools', () => {
  it('makes every color readable on the dark background', () => {
    for (const hex of [...ORIGINAL, ...DARK]) {
      expect(
        ColorTools.contrast(ColorTools.readable(hex), SURFACE),
        hex,
      ).toBeGreaterThanOrEqual(3);
      expect(
        ColorTools.contrast(
          ColorTools.readable(hex, ColorTools.TEXT_CONTRAST),
          SURFACE,
        ),
        hex,
      ).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('keeps colors that are readable already', () => {
    for (const hex of ['#ffffff', '#ff77cc', '#ffa500', '#eeee00', '#55aa00']) {
      expect(ColorTools.readable(hex)).toBe(hex);
    }
  });

  it('lightens black and charcoal more, as they have no hue to stand out with', () => {
    for (const hex of ['#000000', '#36454f']) {
      expect(
        ColorTools.contrast(ColorTools.readable(hex), SURFACE),
      ).toBeGreaterThanOrEqual(4.5);
    }
    expect(
      ColorTools.contrast(ColorTools.readable('#cc0000'), SURFACE),
    ).toBeLessThan(4.5);
  });

  it('falls back to white without a color', () => {
    expect(ColorTools.readable(undefined)).toBe('#ffffff');
  });

  it('draws two teams in different, readable colors', () => {
    const colors = [...ORIGINAL, ...DARK, '#f8f8f8', undefined];
    for (const hex1 of colors) {
      for (const hex2 of colors) {
        const [color1, color2] = ColorTools.teamColors(hex1, hex2);
        expect(ColorTools.isSimilar(color1, color2), hex1 + ' vs ' + hex2).toBe(
          false,
        );
        for (const color of [color1, color2]) {
          expect(
            ColorTools.contrast(color, SURFACE),
            hex1 + ' vs ' + hex2,
          ).toBeGreaterThanOrEqual(3);
        }
      }
    }
  });

  it('offers chart colors that differ from each other and from the team', () => {
    const palette = ColorTools.palette([...ORIGINAL, '#36454f'], '#ff77cc');
    expect(palette).not.toContain('#ff77cc');
    expect(palette.length).toBeGreaterThanOrEqual(9);
    palette.forEach((color, i) =>
      palette
        .slice(i + 1)
        .forEach((other) =>
          expect(
            ColorTools.isSimilar(color, other),
            color + ' vs ' + other,
          ).toBe(false),
        ),
    );
  });

  it('writes in black on light and in white on dark backgrounds', () => {
    expect(ColorTools.contrastingText('#ffffff')).toBe('#000000');
    expect(ColorTools.contrastingText('#36454f')).toBe('#ffffff');
  });
});
