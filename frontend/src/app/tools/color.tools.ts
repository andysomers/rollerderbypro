export class ColorTools {
  private static readonly WHITE = '#ffffff';
  private static readonly BLACK = '#000000';

  // What team colors are drawn on: the surface of lists and fields (secondary-1200).
  private static readonly SURFACE = '#1f252a';

  // Minimum contrasts from the accessibility guidelines (WCAG AA), for shapes and for text.
  public static readonly SHAPE_CONTRAST = 3;
  public static readonly TEXT_CONTRAST = 4.5;

  // RGB distance below which two colors are hard to tell apart.
  private static readonly SIMILAR = 60;

  /**
   * Lightens a color just enough to stand out from the dark background. Colors that already do, are kept.
   */
  public static readable(hex: string | undefined, contrast?: number): string {
    hex = hex || ColorTools.WHITE;
    contrast ??= ColorTools.isGray(hex) ? ColorTools.TEXT_CONTRAST : ColorTools.SHAPE_CONTRAST;
    let result = hex;
    for (let step = 1; step <= 20 && ColorTools.contrast(result, ColorTools.SURFACE) < contrast; step++) {
      result = ColorTools.mixHexColors(hex, ColorTools.WHITE, step / 20);
    }
    return result;
  }

  /**
   * The colors to draw two opposing teams in: readable, and different from each other.
   */
  public static teamColors(hex1: string | undefined, hex2: string | undefined): [string, string] {
    const color1 = ColorTools.readable(hex1);
    const color2 = ColorTools.readable(hex2);
    if (!ColorTools.isSimilar(color1, color2)) {
      return [color1, color2];
    }
    const isLight =
      ColorTools.contrastingText(color2) === ColorTools.BLACK &&
      ColorTools.isSimilar(color2, ColorTools.mixHexColors(color2, ColorTools.WHITE, 0.5));
    return [color1, ColorTools.readable(ColorTools.mixHexColors(color2, isLight ? ColorTools.BLACK : ColorTools.WHITE, 0.5))];
  }

  /**
   * Readable colors that can be told apart from each other and from the given color.
   */
  public static palette(hexes: string[], except: string): string[] {
    const result: string[] = [];
    for (const hex of hexes.map(hex => ColorTools.readable(hex))) {
      if (![except, ...result].some(other => ColorTools.isSimilar(hex, other))) {
        result.push(hex);
      }
    }
    return result;
  }

  /**
   * Black or white, whichever reads best on the background.
   */
  public static contrastingText(background: string): string {
    return ColorTools.contrast(background, ColorTools.BLACK) >= ColorTools.contrast(background, ColorTools.WHITE)
      ? ColorTools.BLACK
      : ColorTools.WHITE;
  }

  /**
   * Contrast ratio between two colors (WCAG): from 1 (none) to 21 (black on white).
   */
  public static contrast(hex1: string, hex2: string): number {
    const luminance1 = ColorTools.luminance(hex1);
    const luminance2 = ColorTools.luminance(hex2);
    return (Math.max(luminance1, luminance2) + 0.05) / (Math.min(luminance1, luminance2) + 0.05);
  }

  public static isSimilar(hex1: string, hex2: string): boolean {
    const rgb1 = ColorTools.toRgb(hex1);
    const rgb2 = ColorTools.toRgb(hex2);
    return Math.hypot(...rgb1.map((value, i) => value - rgb2[i])) < ColorTools.SIMILAR;
  }

  // Without a hue of their own (black, charcoal), colors blend in with grid lines and borders.
  private static isGray(hex: string): boolean {
    const rgb = ColorTools.toRgb(hex);
    return Math.max(...rgb) - Math.min(...rgb) < 40;
  }

  private static luminance(hex: string): number {
    const [r, g, b] = ColorTools.toRgb(hex)
      .map(value => value / 255)
      .map(value => (value <= 0.03928 ? value / 12.92 : Math.pow((value + 0.055) / 1.055, 2.4)));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  }

  private static toRgb(hex: string): number[] {
    return [1, 3, 5].map(i => parseInt(hex.substring(i, i + 2), 16));
  }

  public static mixHexColors(color1: string, color2: string, factor: number): string {
    // Clamp factor to the range [0, 1]
    factor = Math.max(0, Math.min(1, factor));

    // Extract RGB components from the first color
    const r1 = parseInt(color1.substring(1, 3), 16);
    const g1 = parseInt(color1.substring(3, 5), 16);
    const b1 = parseInt(color1.substring(5, 7), 16);

    // Extract RGB components from the second color
    const r2 = parseInt(color2.substring(1, 3), 16);
    const g2 = parseInt(color2.substring(3, 5), 16);
    const b2 = parseInt(color2.substring(5, 7), 16);

    // Calculate the interpolated RGB values
    const r = Math.round(r1 + (r2 - r1) * factor);
    const g = Math.round(g1 + (g2 - g1) * factor);
    const b = Math.round(b1 + (b2 - b1) * factor);

    // Convert each component back to hex and return the combined hex color
    return `#${((1 << 24) + (r << 16) + (g << 8) + b).toString(16).slice(1)}`;
  }

  public static hexToRgba(hex: string, alpha: number): string {
    alpha = Math.max(0, Math.min(1, alpha));
    const normalizedHex = hex.replace('#', '');
    const r = parseInt(normalizedHex.substring(0, 2), 16);
    const g = parseInt(normalizedHex.substring(2, 4), 16);
    const b = parseInt(normalizedHex.substring(4, 6), 16);
    return `rgba(${r}, ${g}, ${b}, ${alpha})`;
  }

  public static rgbToHex(rgb: string): string {
    const result = rgb.match(/[\d.]+/g);
    if (!result || result.length < 3) return '#000000';

    const [r, g, b] = result.map(n => Math.round(parseFloat(n)));

    const toHex = (n: number) => n.toString(16).padStart(2, '0');

    return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
  }

  public static getStyleColor(colorName: string): string {
    const rootStyles = getComputedStyle(document.documentElement);
    const result = rootStyles.getPropertyValue('--' + colorName).trim();
    return ColorTools.rgbToHex(result);
  }
}
