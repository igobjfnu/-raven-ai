import type { AccentColor, AccentGlow, UserPreferences } from '../types/chat';

export interface AccentPreset {
  id: Exclude<AccentColor, 'custom'>;
  hex: string;
  secondaryHex: string;
  labelAr: string;
  labelEn: string;
  descriptionAr: string;
  descriptionEn: string;
}

export const ACCENT_PRESETS: AccentPreset[] = [
  {
    id: 'violet',
    hex: '#7C3AED',
    secondaryHex: '#3B82F6',
    labelAr: 'بنفسجي هادئ',
    labelEn: 'Soft Violet',
    descriptionAr: 'هوية RAVEN الأصلية',
    descriptionEn: 'Signature RAVEN tone',
  },
  {
    id: 'blue',
    hex: '#2563EB',
    secondaryHex: '#06B6D4',
    labelAr: 'أزرق تقني',
    labelEn: 'Tech Blue',
    descriptionAr: 'دقة ووضوح عصري',
    descriptionEn: 'Crisp engineering blue',
  },
  {
    id: 'indigo',
    hex: '#4F46E5',
    secondaryHex: '#8B5CF6',
    labelAr: 'كحلي نيلي',
    labelEn: 'Midnight Indigo',
    descriptionAr: 'عمق وتوازن هادئ',
    descriptionEn: 'Deep calm indigo',
  },
  {
    id: 'cyan',
    hex: '#0891B2',
    secondaryHex: '#3B82F6',
    labelAr: 'سماوي بارد',
    labelEn: 'Arctic Cyan',
    descriptionAr: 'طابع مستقبلي نقي',
    descriptionEn: 'Clean futuristic cyan',
  },
  {
    id: 'emerald',
    hex: '#059669',
    secondaryHex: '#14B8A6',
    labelAr: 'زمردي هادئ',
    labelEn: 'Calm Emerald',
    descriptionAr: 'مريح للجلسات الطويلة',
    descriptionEn: 'Easy on the eyes',
  },
  {
    id: 'rose',
    hex: '#E11D48',
    secondaryHex: '#A855F7',
    labelAr: 'ياقوتي وردي',
    labelEn: 'Velvet Rose',
    descriptionAr: 'حضور جريء وأنيق',
    descriptionEn: 'Bold refined rose',
  },
  {
    id: 'amber',
    hex: '#D97706',
    secondaryHex: '#EF4444',
    labelAr: 'كهرماني دافئ',
    labelEn: 'Warm Amber',
    descriptionAr: 'تباين دافئ ومميز',
    descriptionEn: 'Warm golden contrast',
  },
];

export const SECONDARY_SWATCHES: { hex: string; labelAr: string; labelEn: string }[] = [
  { hex: '#3B82F6', labelAr: 'أزرق محيطي', labelEn: 'Ocean Blue' },
  { hex: '#06B6D4', labelAr: 'فيروزي', labelEn: 'Teal' },
  { hex: '#8B5CF6', labelAr: 'بنفسجي', labelEn: 'Violet' },
  { hex: '#EC4899', labelAr: 'وردي', labelEn: 'Pink' },
  { hex: '#10B981', labelAr: 'زمردي', labelEn: 'Emerald' },
  { hex: '#F59E0B', labelAr: 'ذهبي', labelEn: 'Gold' },
];

export const DEFAULT_CUSTOM_ACCENT_HEX = '#7C3AED';
export const DEFAULT_SECONDARY_HEX = 'auto';
export const DEFAULT_ACCENT_INTENSITY = 100;
export const DEFAULT_ACCENT_GLOW: AccentGlow = 'balanced';

export const ACCENT_GLOW_OPTIONS: {
  id: AccentGlow;
  labelAr: string;
  labelEn: string;
  opacity: number;
  logoBlur: number;
}[] = [
  { id: 'off', labelAr: 'بدون', labelEn: 'Off', opacity: 0, logoBlur: 0 },
  { id: 'subtle', labelAr: 'هادئ', labelEn: 'Subtle', opacity: 0.08, logoBlur: 6 },
  { id: 'balanced', labelAr: 'متوازن', labelEn: 'Balanced', opacity: 0.16, logoBlur: 11 },
  { id: 'vivid', labelAr: 'بارز', labelEn: 'Vivid', opacity: 0.28, logoBlur: 18 },
];

const HEX_PATTERN = /^#[0-9a-fA-F]{6}$/;

export function isValidHexColor(value: string | undefined | null): value is string {
  return typeof value === 'string' && HEX_PATTERN.test(value.trim());
}

export function normalizeHex(value: string, fallback = DEFAULT_CUSTOM_ACCENT_HEX): string {
  const trimmed = value.trim();
  const withHash = trimmed.startsWith('#') ? trimmed : `#${trimmed}`;
  if (HEX_PATTERN.test(withHash)) {
    return withHash.toUpperCase();
  }
  return fallback;
}

interface RGB {
  r: number;
  g: number;
  b: number;
}

interface HSL {
  h: number;
  s: number;
  l: number;
}

function hexToRgb(hex: string): RGB {
  const clean = hex.replace('#', '');
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function rgbToHex({ r, g, b }: RGB): string {
  const toHex = (n: number) =>
    Math.min(255, Math.max(0, Math.round(n)))
      .toString(16)
      .padStart(2, '0');
  return `#${toHex(r)}${toHex(g)}${toHex(b)}`.toUpperCase();
}

function rgbToHsl({ r, g, b }: RGB): HSL {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const d = max - min;
  let h = 0;
  const l = (max + min) / 2;
  let s = 0;

  if (d !== 0) {
    s = d / (1 - Math.abs(2 * l - 1));
    switch (max) {
      case rn:
        h = ((gn - bn) / d) % 6;
        break;
      case gn:
        h = (bn - rn) / d + 2;
        break;
      default:
        h = (rn - gn) / d + 4;
        break;
    }
    h *= 60;
    if (h < 0) h += 360;
  }

  return { h, s: s * 100, l: l * 100 };
}

function hslToRgb({ h, s, l }: HSL): RGB {
  const hue = ((h % 360) + 360) % 360;
  const sat = Math.min(100, Math.max(0, s)) / 100;
  const lig = Math.min(100, Math.max(0, l)) / 100;
  const c = (1 - Math.abs(2 * lig - 1)) * sat;
  const x = c * (1 - Math.abs(((hue / 60) % 2) - 1));
  const m = lig - c / 2;

  let rn = 0;
  let gn = 0;
  let bn = 0;

  if (hue < 60) {
    rn = c;
    gn = x;
  } else if (hue < 120) {
    rn = x;
    gn = c;
  } else if (hue < 180) {
    gn = c;
    bn = x;
  } else if (hue < 240) {
    gn = x;
    bn = c;
  } else if (hue < 300) {
    rn = x;
    bn = c;
  } else {
    rn = c;
    bn = x;
  }

  return {
    r: (rn + m) * 255,
    g: (gn + m) * 255,
    b: (bn + m) * 255,
  };
}

function hslToHex(hsl: HSL): string {
  return rgbToHex(hslToRgb(hsl));
}

function relativeLuminance({ r, g, b }: RGB): number {
  const linearize = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * linearize(r) + 0.7152 * linearize(g) + 0.0722 * linearize(b);
}

export function getContrastRatio(hexA: string, hexB: string): number {
  const lumA = relativeLuminance(hexToRgb(hexA));
  const lumB = relativeLuminance(hexToRgb(hexB));
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

export function clampIntensity(value: number | undefined): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_ACCENT_INTENSITY;
  return Math.min(130, Math.max(50, Math.round(value)));
}

export interface ComputedAccentPalette {
  presetId: AccentColor;
  baseHex: string;
  secondaryHex: string;
  intensity: number;
  glow: AccentGlow;
  glowOpacity: number;
  logoBlur: number;
  scale: Record<50 | 100 | 200 | 300 | 400 | 500 | 600 | 700 | 800 | 900 | 950, string>;
  onAccent: string;
  contrastRatio: number;
  contrastGrade: 'AAA' | 'AA' | 'AA Large' | 'Low';
}

export function resolveAccentConfig(prefs: Pick<
  UserPreferences,
  'accentColor' | 'customAccentHex' | 'customSecondaryHex' | 'accentIntensity' | 'accentGlow'
>): ComputedAccentPalette {
  const preset = ACCENT_PRESETS.find((p) => p.id === prefs.accentColor);
  const presetId: AccentColor =
    prefs.accentColor === 'custom'
      ? 'custom'
      : preset?.id ?? 'violet';

  const rawPrimary =
    presetId === 'custom' && isValidHexColor(prefs.customAccentHex)
      ? prefs.customAccentHex.toUpperCase()
      : preset?.hex ?? DEFAULT_CUSTOM_ACCENT_HEX;

  const intensity = clampIntensity(prefs.accentIntensity);
  const intensityFactor = intensity / 100;

  const baseHsl = rgbToHsl(hexToRgb(rawPrimary));
  const satScale = (mult: number) => Math.min(96, Math.max(6, baseHsl.s * mult * intensityFactor));

  const rawSecondary =
    prefs.customSecondaryHex &&
    prefs.customSecondaryHex !== 'auto' &&
    isValidHexColor(prefs.customSecondaryHex)
      ? prefs.customSecondaryHex.toUpperCase()
      : preset?.secondaryHex ??
        hslToHex({
          h: baseHsl.h - 36,
          s: Math.min(92, Math.max(42, baseHsl.s * 0.92 * intensityFactor)),
          l: 60,
        });

  const secondaryHsl = rgbToHsl(hexToRgb(rawSecondary));
  const adjustedSecondary = hslToHex({
    h: secondaryHsl.h,
    s: Math.min(96, Math.max(10, secondaryHsl.s * intensityFactor)),
    l: Math.min(72, Math.max(42, secondaryHsl.l)),
  });

  // Ensure shade 600 keeps crisp contrast for buttons across any hue (e.g. yellow/cyan)
  const raw600 = hslToHex({
    h: baseHsl.h,
    s: satScale(1.0),
    l: Math.min(54, Math.max(36, baseHsl.l * 0.96)),
  });
  let shade600 = raw600;
  let whiteContrast = getContrastRatio(shade600, '#FFFFFF');
  // Slightly deepen ultra-bright hues (like pure yellow/lime) so white text stays crisp on buttons
  let deepenStep = 0;
  while (whiteContrast < 4.5 && deepenStep < 5) {
    deepenStep += 1;
    const h = rgbToHsl(hexToRgb(shade600));
    shade600 = hslToHex({ h: h.h, s: h.s, l: Math.max(24, h.l - 5) });
    whiteContrast = getContrastRatio(shade600, '#FFFFFF');
  }

  const shade600Hsl = rgbToHsl(hexToRgb(shade600));
  const shade500 = hslToHex({
    h: baseHsl.h,
    s: satScale(1.02),
    l: Math.min(64, Math.max(46, shade600Hsl.l + 9)),
  });

  const scale: ComputedAccentPalette['scale'] = {
    50: hslToHex({ h: baseHsl.h, s: satScale(0.75), l: 96 }),
    100: hslToHex({ h: baseHsl.h, s: satScale(0.8), l: 92 }),
    200: hslToHex({ h: baseHsl.h, s: satScale(0.85), l: 86 }),
    300: hslToHex({ h: baseHsl.h, s: satScale(0.9), l: 78 }),
    400: hslToHex({ h: baseHsl.h, s: satScale(0.95), l: 67 }),
    500: shade500,
    600: shade600,
    700: hslToHex({ h: baseHsl.h, s: satScale(1.0), l: Math.max(22, shade600Hsl.l - 7) }),
    800: hslToHex({ h: baseHsl.h, s: satScale(0.95), l: Math.max(18, shade600Hsl.l - 14) }),
    900: hslToHex({ h: baseHsl.h, s: satScale(0.88), l: Math.max(14, shade600Hsl.l - 20) }),
    950: hslToHex({ h: baseHsl.h, s: satScale(0.85), l: 10 }),
  };

  const darkContrast = getContrastRatio(shade600, '#070B16');
  const onAccent = whiteContrast >= darkContrast ? '#FFFFFF' : '#070B16';
  const contrastRatio = Math.max(whiteContrast, darkContrast);
  const contrastGrade: ComputedAccentPalette['contrastGrade'] =
    contrastRatio >= 7
      ? 'AAA'
      : contrastRatio >= 4.5
      ? 'AA'
      : contrastRatio >= 3
      ? 'AA Large'
      : 'Low';

  const glowOption =
    ACCENT_GLOW_OPTIONS.find((g) => g.id === prefs.accentGlow) ?? ACCENT_GLOW_OPTIONS[2];

  return {
    presetId,
    baseHex: rawPrimary,
    secondaryHex: adjustedSecondary,
    intensity,
    glow: glowOption.id,
    glowOpacity: glowOption.opacity,
    logoBlur: glowOption.logoBlur,
    scale,
    onAccent,
    contrastRatio,
    contrastGrade,
  };
}

export function applyAccentPaletteToDocument(palette: ComputedAccentPalette): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const rgbPrimary = hexToRgb(palette.scale[500]);
  const rgbSecondary = hexToRgb(palette.secondaryHex);

  root.style.setProperty('--color-violet-50', palette.scale[50]);
  root.style.setProperty('--color-violet-100', palette.scale[100]);
  root.style.setProperty('--color-violet-200', palette.scale[200]);
  root.style.setProperty('--color-violet-300', palette.scale[300]);
  root.style.setProperty('--color-violet-400', palette.scale[400]);
  root.style.setProperty('--color-violet-500', palette.scale[500]);
  root.style.setProperty('--color-violet-600', palette.scale[600]);
  root.style.setProperty('--color-violet-700', palette.scale[700]);
  root.style.setProperty('--color-violet-800', palette.scale[800]);
  root.style.setProperty('--color-violet-900', palette.scale[900]);
  root.style.setProperty('--color-violet-950', palette.scale[950]);

  root.style.setProperty('--raven-accent-primary', palette.baseHex);
  root.style.setProperty('--raven-accent-secondary', palette.secondaryHex);
  root.style.setProperty('--raven-accent-rgb', `${rgbPrimary.r}, ${rgbPrimary.g}, ${rgbPrimary.b}`);
  root.style.setProperty(
    '--raven-accent-secondary-rgb',
    `${rgbSecondary.r}, ${rgbSecondary.g}, ${rgbSecondary.b}`
  );
  root.style.setProperty('--raven-on-accent', palette.onAccent);
  root.style.setProperty('--raven-glow-opacity', String(palette.glowOpacity));
  root.style.setProperty('--raven-logo-glow-blur', `${palette.logoBlur}px`);
  root.dataset.accent = palette.presetId;
  root.dataset.accentGlow = palette.glow;
}

export function getAccentResetFields(): Pick<
  UserPreferences,
  'accentColor' | 'customAccentHex' | 'customSecondaryHex' | 'accentIntensity' | 'accentGlow'
> {
  return {
    accentColor: 'violet',
    customAccentHex: DEFAULT_CUSTOM_ACCENT_HEX,
    customSecondaryHex: DEFAULT_SECONDARY_HEX,
    accentIntensity: DEFAULT_ACCENT_INTENSITY,
    accentGlow: DEFAULT_ACCENT_GLOW,
  };
}
