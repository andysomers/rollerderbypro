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
    // #cc0000 has a hue, so it only needs the shape contrast (3). Its own contrast
    // is 2.63 (< 3), so it is lightened, but only until it passes 3, not 4.5.
    const red = ColorTools.contrast(ColorTools.readable('#cc0000'), SURFACE);
    expect(red).toBeGreaterThanOrEqual(3);
    expect(red).toBeLessThan(4.5);
  });

  it('gives black exactly the first grey step that reaches 4.5 on the surface', () => {
    // Surface luminance 0.0178 -> 4.5 needs luminance >= 0.2552, i.e. grey >= 139.
    // Step 10 of 20 is round(127.5) = 128 (too dark), step 11 is round(140.25) = 140 = 0x8c.
    expect(ColorTools.readable('#000000')).toBe('#8c8c8c');
  });

  it('stops at white after 20 steps when the contrast cannot be reached', () => {
    // white on the surface is 15.5, so 21 is out of reach: the loop ends at step 20
    expect(ColorTools.readable('#000000', 21)).toBe('#ffffff');
  });

  it('treats a color as gray below a channel spread of 40, and not from 40', () => {
    // Both have contrast ~4.1 on the surface: enough for shapes (3), not for text (4.5).
    expect(ColorTools.readable('#8080a8')).toBe('#8080a8'); // spread 40: not gray
    expect(ColorTools.readable('#8080a7')).not.toBe('#8080a7'); // spread 39: gray
    expect(ColorTools.contrast(ColorTools.readable('#8080a7'), SURFACE)).toBeGreaterThanOrEqual(4.5);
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
    // every input color is either kept or too similar to a kept color / the team color
    for (const hex of [...ORIGINAL, '#36454f']) {
      const readable = ColorTools.readable(hex);
      expect(
        [...palette, '#ff77cc'].some((kept) => ColorTools.isSimilar(readable, kept)),
        hex,
      ).toBe(true);
    }
    expect(palette).toContain('#ffffff');
    // black is lightened (see above) and so appears as #8c8c8c, not as #000000
    expect(palette).toContain('#8c8c8c');
    expect(palette).not.toContain('#000000');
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

  it('has a palette of nothing for an empty list', () => {
    expect(ColorTools.palette([], '#ff77cc')).toEqual([]);
  });

  it('leaves out colors too similar to an earlier one or to the excepted color', () => {
    expect(ColorTools.palette(['#ffffff', '#fefefe'], '#000000')).toEqual(['#ffffff']);
    expect(ColorTools.palette(['#ffffff'], '#fafafa')).toEqual([]);
  });

  it('picks black text on #767676 and white on #757575 (the contrast tie lies between)', () => {
    // grey 118: black 4.62 vs white 4.54; grey 117: black 4.56 vs white 4.61
    expect(ColorTools.contrastingText('#767676')).toBe('#000000');
    expect(ColorTools.contrastingText('#757575')).toBe('#ffffff');
  });

  it('computes the contrast ratio from reference values', () => {
    expect(ColorTools.contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
    expect(ColorTools.contrast('#ffffff', '#000000')).toBeCloseTo(21, 5);
    expect(ColorTools.contrast('#3333ff', '#3333ff')).toBeCloseTo(1, 5);
    // #808080: 128/255 = 0.502 -> ((0.502+0.055)/1.055)^2.4 = 0.2159 = luminance
    // vs black (0.2159+0.05)/0.05 = 5.32; vs white 1.05/(0.2159+0.05) = 3.95
    expect(ColorTools.contrast('#808080', '#000000')).toBeCloseTo(5.32, 1);
    expect(ColorTools.contrast('#808080', '#ffffff')).toBeCloseTo(3.95, 1);
  });

  it('weighs the channels of the luminance (green most, blue least)', () => {
    // pure channels have luminance 0.2126 (r), 0.7152 (g), 0.0722 (b); vs black: L/0.05 + 1
    expect(ColorTools.contrast('#ff0000', '#000000')).toBeCloseTo(0.2126 / 0.05 + 1, 3);
    expect(ColorTools.contrast('#00ff00', '#000000')).toBeCloseTo(0.7152 / 0.05 + 1, 3);
    expect(ColorTools.contrast('#0000ff', '#000000')).toBeCloseTo(0.0722 / 0.05 + 1, 3);
  });

  it('calls colors similar below an RGB distance of 60, not at 60', () => {
    expect(ColorTools.isSimilar('#000000', '#3b0000')).toBe(true); // 59
    expect(ColorTools.isSimilar('#000000', '#3c0000')).toBe(false); // 60
    expect(ColorTools.isSimilar('#000000', '#233000')).toBe(true); // sqrt(35^2+48^2) = 59.4
    expect(ColorTools.isSimilar('#000000', '#243000')).toBe(false); // sqrt(36^2+48^2) = 60
    expect(ColorTools.isSimilar('#243000', '#000000')).toBe(false);
  });

  it('darkens the second team color when both teams are light', () => {
    // #f8f8f8 twice: color2 (248) is light, so it is mixed halfway to black = 124. That only
    // reaches contrast 3.7 (< 4.5 for grey), so it is lightened: step 3 = 124 + 131*3/20 = 144 (0x90)
    expect(ColorTools.teamColors('#f8f8f8', '#f8f8f8')).toEqual(['#f8f8f8', '#909090']);
  });

  it('lightens the second team color when both teams are dark', () => {
    // black twice -> #8c8c8c twice; color2 is mixed halfway to white: 140 + 115/2 = 197.5 -> 198 (0xc6)
    expect(ColorTools.teamColors('#000000', '#000000')).toEqual(['#8c8c8c', '#c6c6c6']);
  });

  it('keeps both team colors when they already differ', () => {
    expect(ColorTools.teamColors('#ffffff', '#ffa500')).toEqual(['#ffffff', '#ffa500']);
  });

  it('mixes two colors by a factor, clamped to 0..1 and rounded per channel', () => {
    expect(ColorTools.mixHexColors('#000000', '#ffffff', -1)).toBe('#000000');
    expect(ColorTools.mixHexColors('#000000', '#ffffff', 2)).toBe('#ffffff');
    expect(ColorTools.mixHexColors('#000000', '#ffffff', 0.5)).toBe('#808080'); // 127.5 -> 128
    expect(ColorTools.mixHexColors('#000000', '#0000ff', 0.25)).toBe('#000040'); // 63.75 -> 64
    expect(ColorTools.mixHexColors('#ff0000', '#00ff00', 0.5)).toBe('#808000');
  });

  it('turns a hex color into rgba, clamping alpha to 0..1 and accepting a missing #', () => {
    expect(ColorTools.hexToRgba('#ff8000', 0.5)).toBe('rgba(255, 128, 0, 0.5)');
    expect(ColorTools.hexToRgba('#ff8000', 2)).toBe('rgba(255, 128, 0, 1)');
    expect(ColorTools.hexToRgba('#ff8000', -1)).toBe('rgba(255, 128, 0, 0)');
    expect(ColorTools.hexToRgba('0a141e', 1)).toBe('rgba(10, 20, 30, 1)');
  });

  it('turns an rgb string into hex, rounding channels and ignoring alpha', () => {
    expect(ColorTools.rgbToHex('rgb(255, 128, 0)')).toBe('#ff8000');
    expect(ColorTools.rgbToHex('rgba(10, 20, 30, 0.5)')).toBe('#0a141e');
    expect(ColorTools.rgbToHex('rgb(0.5, 127.5, 254.4)')).toBe('#0180fe');
  });

  it('falls back to black when the rgb string has fewer than three numbers', () => {
    expect(ColorTools.rgbToHex('rgb(255, 128)')).toBe('#000000');
    expect(ColorTools.rgbToHex('')).toBe('#000000');
  });
});
