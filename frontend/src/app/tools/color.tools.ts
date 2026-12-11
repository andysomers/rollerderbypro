import {Color} from "../models/color";

export class ColorTools {

  private static readonly COLORS: Color[] = [
    {code: 'black', name: 'Black', hex: '#000000'},
    {code: 'blue', name: 'Blue', hex: '#3333ff'},
    {code: 'brown', name: 'Brown', hex: '#aa5500'},
    {code: 'green', name: 'Green', hex: '#55aa00'},
    {code: 'orange', name: 'Orange', hex: '#FFA500'},
    {code: 'pink', name: 'Pink', hex: '#FF77cc'},
    {code: 'purple', name: 'Purple', hex: '#990099'},
    {code: 'red', name: 'Red', hex: '#cc0000'},
    {code: 'white', name: 'White', hex: '#FFFFFF'},
    {code: 'yellow', name: 'Yellow', hex: '#eeee00'},
  ].sort((a, b) => a.name.localeCompare(b.name));

  // Built-in colors plus the ones users added. Only replaced when those change, never modified.
  private static colors: Color[] = ColorTools.COLORS;

  public static getColors(): Color[] {
    return ColorTools.colors;
  }

  public static getBuiltInColors(): Color[] {
    return ColorTools.COLORS;
  }

  public static find(code: string | undefined): Color | undefined {
    return ColorTools.colors.find(color => color.code === code);
  }

  public static setCustomColors(customColors: Color[]): void {
    ColorTools.colors = [...ColorTools.COLORS, ...customColors].sort((a, b) => a.name.localeCompare(b.name));
  }

  public static addCustomColor(color: Color): void {
    const customColors = ColorTools.colors.filter(candidate => !ColorTools.COLORS.includes(candidate));
    ColorTools.setCustomColors([...customColors, color]);
  }

  public static toHex(color: string | undefined, blackToWhite: boolean = false): string {
    color = blackToWhite && color === 'black' ? 'white' : color;
    const hex = ColorTools.find(color)?.hex;
    return !hex ? ColorTools.toHex('white') : hex;
  }

  public static mixHexColors(color1: string, color2: string, factor: number): string {
    // Clamp factor to the range [0, 1]
    factor = Math.max(0, Math.min(1, factor));

    // Extract RGB components from the first color
    let r1 = parseInt(color1.substring(1, 3), 16);
    let g1 = parseInt(color1.substring(3, 5), 16);
    let b1 = parseInt(color1.substring(5, 7), 16);

    // Extract RGB components from the second color
    let r2 = parseInt(color2.substring(1, 3), 16);
    let g2 = parseInt(color2.substring(3, 5), 16);
    let b2 = parseInt(color2.substring(5, 7), 16);

    // Calculate the interpolated RGB values
    let r = Math.round(r1 + (r2 - r1) * factor);
    let g = Math.round(g1 + (g2 - g1) * factor);
    let b = Math.round(b1 + (b2 - b1) * factor);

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
