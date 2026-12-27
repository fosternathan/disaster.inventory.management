import {
  createDarkTheme,
  createLightTheme,
  webDarkTheme,
  webLightTheme,
  type BrandVariants,
  type Theme,
} from '@fluentui/react-components';

export type AppEnvironment = 'Test' | 'Production';

export function getAppEnvironment(): AppEnvironment {
  const raw = (import.meta.env.VITE_APP_ENVIRONMENT ?? 'Test').trim();
  return raw.toLowerCase() === 'production' ? 'Production' : 'Test';
}

/**
 * Builds a 16-shade Fluent BrandVariants ramp from one base hex, anchoring
 * the given color at shade 80 (the shade Fluent themes use for
 * colorBrandBackground/colorBrandStroke1) and interpolating lightness out
 * to near-black/near-white at the ramp's ends. Not Fluent's own perceptual
 * ramp algorithm, but close enough for a single accent color like this.
 */
function createBrandRampFromHex(hex: string): BrandVariants {
  const { h, s, l } = hexToHsl(hex);
  const shades = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100, 110, 120, 130, 140, 150, 160];
  const baseIndex = shades.indexOf(80);
  const darkEnd = 4; // lightness % at shade 10
  const lightEnd = 96; // lightness % at shade 160

  const ramp = {} as BrandVariants;
  shades.forEach((shade, i) => {
    const lightness =
      i <= baseIndex
        ? darkEnd + ((l - darkEnd) * i) / baseIndex
        : l + ((lightEnd - l) * (i - baseIndex)) / (shades.length - 1 - baseIndex);
    (ramp as Record<number, string>)[shade] = hslToHex(h, s, lightness);
  });
  return ramp;
}

function hexToHsl(hex: string): { h: number; s: number; l: number } {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  let h = 0;
  const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (d !== 0) {
    switch (max) {
      case r:
        h = ((g - b) / d) % 6;
        break;
      case g:
        h = (b - r) / d + 2;
        break;
      default:
        h = (r - g) / d + 4;
    }
    h *= 60;
    if (h < 0) h += 360;
  }
  return { h, s: s * 100, l: l * 100 };
}

function hslToHex(h: number, s: number, l: number): string {
  const sN = s / 100;
  const lN = l / 100;
  const c = (1 - Math.abs(2 * lN - 1)) * sN;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = lN - c / 2;
  let [r, g, b] = [0, 0, 0];
  if (h < 60) [r, g, b] = [c, x, 0];
  else if (h < 120) [r, g, b] = [x, c, 0];
  else if (h < 180) [r, g, b] = [0, c, x];
  else if (h < 240) [r, g, b] = [0, x, c];
  else if (h < 300) [r, g, b] = [x, 0, c];
  else [r, g, b] = [c, 0, x];

  const toHex = (v: number) =>
    Math.round((v + m) * 255)
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`;
}

/** Production brand color. */
const PRODUCTION_TEAL = '#0F766E';

export type ThemeMode = 'light' | 'dark';
export type ThemePreference = ThemeMode | 'system';

// The dark ramp's base is a touch lighter so buttons and links keep contrast on dark surfaces.
const tealRamp = createBrandRampFromHex(PRODUCTION_TEAL);
const tealDarkRamp = createBrandRampFromHex('#14897F');

// Surfaces get a faint brand tint and clearer layering (page < card) so the UI has depth.
const productionLight: Theme = {
  ...createLightTheme(tealRamp),
  colorNeutralBackground2: '#F2F9F8',
  colorNeutralBackground3: '#E6F2F0',
};
const productionDark: Theme = {
  ...createDarkTheme(tealDarkRamp),
  colorNeutralBackground1: '#131C1B',
  colorNeutralBackground2: '#0F1615',
  colorNeutralBackground3: '#0C1211',
  colorNeutralBackground4: '#0A0F0E',
  colorNeutralBackground5: '#1F2D2B',
};
const testLight: Theme = {
  ...webLightTheme,
  colorNeutralBackground2: '#F3F7FC',
  colorNeutralBackground3: '#E9F0F9',
};
const testDark: Theme = {
  ...webDarkTheme,
  colorNeutralBackground1: '#141A22',
  colorNeutralBackground2: '#0F141B',
  colorNeutralBackground3: '#0B0F14',
  colorNeutralBackground4: '#090C10',
  colorNeutralBackground5: '#222C39',
};

/** Tint behind required inputs (read by index.css). Light keeps Fluent's yellow; dark uses a faint red wash
    tint, since the dark-palette yellow reads as olive and clashes with the surfaces. */
const REQUIRED_FIELD_TOKEN = 'colorRequiredFieldBackground';
const REQUIRED_FIELD_DARK = '#2E1C20'; // faint red wash over the dark surface; keeps text contrast

export function getThemeFor(environment: AppEnvironment, mode: ThemeMode, color = ''): Theme {
  // An organization's own colour replaces the built-in one; the header still says when this is a test copy.
  const own = /^#[0-9a-f]{6}$/i.test(color) ? createBrandRampFromHex(color) : null;
  const base = own
    ? mode === 'dark' ? createDarkTheme(own) : createLightTheme(own)
    :
    environment === 'Production'
      ? mode === 'dark' ? productionDark : productionLight
      : mode === 'dark' ? testDark : testLight;
  if (mode !== 'dark') return base;
  return { ...base, [REQUIRED_FIELD_TOKEN]: REQUIRED_FIELD_DARK } as Theme;
}

/** Light theme for the environment; used by non-UI consumers such as the reservation-report PDF. */
export function getAppTheme(): { theme: Theme; environment: AppEnvironment } {
  const environment = getAppEnvironment();
  return { theme: getThemeFor(environment, 'light'), environment };
}
