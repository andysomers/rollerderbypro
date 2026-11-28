import {Injectable} from "@angular/core";
import {Tenant} from "../models/tenant";

export interface ThemePreset {
  label: string;
  color: string;
}

export const THEME_PRESETS: ThemePreset[] = [
  {label: 'Pink',   color: '#ff3c93'},
  {label: 'Rose',   color: '#f43f5e'},
  {label: 'Orange', color: '#f97316'},
  {label: 'Amber',  color: '#f59e0b'},
  {label: 'Green',  color: '#22c55e'},
  {label: 'Teal',   color: '#14b8a6'},
  {label: 'Cyan',   color: '#06b6d4'},
  {label: 'Blue',   color: '#3b82f6'},
  {label: 'Indigo', color: '#6366f1'},
  {label: 'Purple', color: '#a855f7'},
];

interface Rgb {
  r: number;
  g: number;
  b: number;
}

@Injectable({
  providedIn: 'root'
})
export class ThemeService {
  private static readonly CACHE_KEY = 'theme-primary';
  private readonly defaultPrimary = '#ff3c93';

  constructor() {
    this.applyCached();
  }

  private applyCached(): void {
    const cached = localStorage.getItem(ThemeService.CACHE_KEY);
    if (cached) {
      const primary = this.normalizeHex(cached, this.defaultPrimary);
      const secondary = this.deriveSecondary(primary);
      this.applyPalette(primary, secondary);
    }
  }

  private readonly shadeSteps: {[key: string]: number} = {
    '20': 40,
    '50': 36,
    '100': 30,
    '200': 21,
    '300': 12,
    '400': 6,
    '600': 0,
    '700': -9,
    '800': -15,
    '900': -20,
    '1000': -32,
    '1100': -40,
    '1200': -45,
    '1300': -47,
    '1400': -49,
  };

  private readonly secondaryHues: {[primary: string]: number} = {
    '#ff3c93': 210,  // Pink → Steel blue
    '#f43f5e': 215,  // Rose → Slate blue
    '#f97316': 220,  // Orange → Ocean blue
    '#f59e0b': 230,  // Amber → Royal blue
    '#22c55e': 240,  // Green → Indigo
    '#14b8a6': 245,  // Teal → Deep indigo
    '#06b6d4': 250,  // Cyan → Blue-violet
    '#3b82f6': 195,  // Blue → Teal-steel
    '#6366f1': 200,  // Indigo → Cyan-steel
    '#a855f7': 205,  // Purple → Sky blue
  };

  public deriveSecondary(primaryHex: string): string {
    const hex = this.normalizeHex(primaryHex, this.defaultPrimary);
    const hue = this.secondaryHues[hex] ?? 215;
    const result = this.hslToRgb(hue, 14, 59);
    return this.rgbToHex(result.r, result.g, result.b);
  }

  public badgeColors(primaryHex: string): {background: string, text: string} {
    const hex = this.normalizeHex(primaryHex, this.defaultPrimary);
    const rgb = this.hexToRgb(hex);
    const hsl = this.rgbToHsl(rgb.r, rgb.g, rgb.b);
    const bgLightness = this.clamp(hsl.l - 40, 12, 22);
    const textLightness = this.clamp(hsl.l + 25, 75, 90);
    const bgRgb = this.hslToRgb(hsl.h, hsl.s, bgLightness);
    const textRgb = this.hslToRgb(hsl.h, hsl.s, textLightness);
    return {
      background: this.rgbToHex(bgRgb.r, bgRgb.g, bgRgb.b),
      text: this.rgbToHex(textRgb.r, textRgb.g, textRgb.b),
    };
  }

  public reset(): void {
    localStorage.removeItem(ThemeService.CACHE_KEY);
    const secondary = this.deriveSecondary(this.defaultPrimary);
    this.applyPalette(this.defaultPrimary, secondary);
  }

  public applyTenant(tenant?: Tenant): void {
    const primary = this.normalizeHex(tenant?.primaryColor, this.defaultPrimary);
    localStorage.setItem(ThemeService.CACHE_KEY, primary);
    const secondary = this.deriveSecondary(primary);
    this.applyPalette(primary, secondary);
  }

  private applyPalette(primary: string, secondary: string): void {
    const root = document.documentElement;

    const primaryScale = this.buildScale(primary);
    const secondaryScale = this.buildScale(secondary);
    const neutralScale = this.buildScale(secondary);

    this.setFamily(root, 'primary', primaryScale);
    this.setFamily(root, 'secondary', secondaryScale);
    this.setFamily(root, 'neutral', neutralScale);
  }

  private setFamily(root: HTMLElement, name: string, scale: {[key: string]: string}): void {
    root.style.setProperty(`--${name}`, scale['600']);
    for (const key of Object.keys(scale)) {
      root.style.setProperty(`--${name}-${key}`, scale[key]);
    }
  }

  private buildScale(baseHex: string): {[key: string]: string} {
    const scale: {[key: string]: string} = {};
    for (const [step, delta] of Object.entries(this.shadeSteps)) {
      scale[step] = this.adjustLightness(baseHex, delta);
    }
    return scale;
  }

  private normalizeHex(hex: string | undefined, fallback: string): string {
    if (!hex) {
      return fallback;
    }
    const trimmed = hex.trim();
    const match = /^#([0-9a-fA-F]{6})$/.exec(trimmed);
    return match ? `#${match[1].toLowerCase()}` : fallback;
  }

  private adjustLightness(hex: string, delta: number): string {
    const rgb = this.hexToRgb(hex);
    const hsl = this.rgbToHsl(rgb.r, rgb.g, rgb.b);
    const lightness = this.clamp(hsl.l + delta, 0, 100);
    const adjusted = this.hslToRgb(hsl.h, hsl.s, lightness);
    return this.rgbToHex(adjusted.r, adjusted.g, adjusted.b);
  }

  private hexToRgb(hex: string): Rgb {
    const value = hex.replace('#', '');
    return {
      r: parseInt(value.substring(0, 2), 16),
      g: parseInt(value.substring(2, 4), 16),
      b: parseInt(value.substring(4, 6), 16),
    };
  }

  private rgbToHex(r: number, g: number, b: number): string {
    const toHex = (value: number) => value.toString(16).padStart(2, '0');
    return `#${toHex(this.clamp(valueToInt(r), 0, 255))}${toHex(this.clamp(valueToInt(g), 0, 255))}${toHex(this.clamp(valueToInt(b), 0, 255))}`;
  }

  private rgbToHsl(r: number, g: number, b: number): {h: number, s: number, l: number} {
    const rn = r / 255;
    const gn = g / 255;
    const bn = b / 255;

    const max = Math.max(rn, gn, bn);
    const min = Math.min(rn, gn, bn);
    const delta = max - min;

    let h = 0;
    if (delta !== 0) {
      if (max === rn) {
        h = ((gn - bn) / delta) % 6;
      } else if (max === gn) {
        h = (bn - rn) / delta + 2;
      } else {
        h = (rn - gn) / delta + 4;
      }
      h *= 60;
      if (h < 0) {
        h += 360;
      }
    }

    const l = (max + min) / 2;
    const s = delta === 0 ? 0 : delta / (1 - Math.abs(2 * l - 1));

    return {
      h: Math.round(h),
      s: Math.round(s * 100),
      l: Math.round(l * 100),
    };
  }

  private hslToRgb(h: number, s: number, l: number): Rgb {
    const sn = this.clamp(s, 0, 100) / 100;
    const ln = this.clamp(l, 0, 100) / 100;
    const c = (1 - Math.abs(2 * ln - 1)) * sn;
    const x = c * (1 - Math.abs((h / 60) % 2 - 1));
    const m = ln - c / 2;

    let r1 = 0;
    let g1 = 0;
    let b1 = 0;

    if (h < 60) {
      r1 = c;
      g1 = x;
    } else if (h < 120) {
      r1 = x;
      g1 = c;
    } else if (h < 180) {
      g1 = c;
      b1 = x;
    } else if (h < 240) {
      g1 = x;
      b1 = c;
    } else if (h < 300) {
      r1 = x;
      b1 = c;
    } else {
      r1 = c;
      b1 = x;
    }

    return {
      r: Math.round((r1 + m) * 255),
      g: Math.round((g1 + m) * 255),
      b: Math.round((b1 + m) * 255),
    };
  }

  private clamp(value: number, min: number, max: number): number {
    return Math.min(Math.max(value, min), max);
  }
}

function valueToInt(value: number): number {
  return Number.isFinite(value) ? Math.round(value) : 0;
}
