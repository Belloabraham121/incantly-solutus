/**
 * Themes (design 10, "Theme"): CSS custom properties on the board's element, so the host's own styles win. Light, dark and
 * high contrast are built in; a host gives `theme: 'dark'` or `theme: { base: 'dark', vars: { accent: '#f59e0b' } }`. A
 * variable name may be given with or without the `--ib-` prefix.
 */

import { DEFAULT_SHEET_LOOK, shadowRamp } from '../painter-2d';
import type { SheetLook, SheetShadow } from '../painter-2d';

export type ThemeName = 'light' | 'dark' | 'highContrast';
export type ThemeOption = ThemeName | { readonly base?: ThemeName; readonly vars?: Readonly<Record<string, string>> };

const COMMON: Readonly<Record<string, string>> = {
  '--ib-radius': '10px',
  '--ib-font': 'system-ui, sans-serif',
  '--ib-tool-size': '34px',
  // A4 and Letter sheets (design 10, "Sheet look"): a white desk, a soft shadow, a hairline edge, no "Page N" label
  '--ib-sheet-fill': '#ffffff',
  '--ib-sheet-backdrop': '#ffffff',
  '--ib-sheet-shadow': '0 2px 12px rgba(0,0,0,0.08)',
  '--ib-sheet-edge': 'rgba(0,0,0,0.06)',
  '--ib-sheet-label': 'none',
};

export const THEMES: Readonly<Record<ThemeName, Readonly<Record<string, string>>>> = {
  light: {
    ...COMMON,
    '--ib-bg': '#fbfbfa',
    '--ib-fg': '#1f2430',
    '--ib-panel': '#ffffff',
    '--ib-border': '#d5d7dd',
    '--ib-hover': '#eef0f4',
    '--ib-accent': '#4f46e5',
    '--ib-accent-soft': '#e0e7ff',
    '--ib-accent-line': '#a5b4fc',
    '--ib-shadow': 'rgba(15,23,42,.14)',
    '--ib-muted': '#5b6472',
  },
  dark: {
    ...COMMON,
    '--ib-bg': '#161a22',
    '--ib-fg': '#e8eaf0',
    '--ib-panel': '#232834',
    '--ib-border': '#3a4150',
    '--ib-hover': '#2f3644',
    '--ib-accent': '#8b93ff',
    '--ib-accent-soft': '#343b66',
    '--ib-accent-line': '#5560d6',
    '--ib-shadow': 'rgba(0,0,0,.5)',
    '--ib-muted': '#a3abbb',
  },
  highContrast: {
    ...COMMON,
    '--ib-bg': '#ffffff',
    '--ib-fg': '#000000',
    '--ib-panel': '#ffffff',
    '--ib-border': '#000000',
    '--ib-hover': '#ffff99',
    '--ib-accent': '#0000cc',
    '--ib-accent-soft': '#cfe0ff',
    '--ib-accent-line': '#0000cc',
    '--ib-shadow': 'rgba(0,0,0,.6)',
    '--ib-muted': '#000000',
    '--ib-sheet-edge': '#000000',
  },
};

const NAMES = Object.keys(THEMES);

/** The name and the variables of a theme option. A name that is not one of the three is `light`; a bad variable is dropped. */
export function themeVars(option: ThemeOption | undefined): { readonly name: string; readonly vars: Readonly<Record<string, string>> } {
  const base: ThemeName = typeof option === 'string' ? (NAMES.includes(option) ? option : 'light') : option?.base !== undefined && NAMES.includes(option.base) ? option.base : 'light';
  const vars: Record<string, string> = { ...THEMES[base] };
  if (typeof option === 'object') {
    for (const [name, value] of Object.entries(option.vars ?? {})) {
      if (typeof value !== 'string' || value === '' || !/^(--)?[a-z][\w-]*$/i.test(name)) continue;
      vars[name.startsWith('--') ? name : `--ib-${name}`] = value;
    }
  }
  return { name: base, vars };
}

/** `r, g, b` 0 to 255 and `a` 0 to 1 of a `#rgb`, `#rgba`, `#rrggbb`, `#rrggbbaa`, `rgb(…)` or `rgba(…)` colour, or null. */
export function parseColor(text: string): { r: number; g: number; b: number; a: number } | null {
  const t = text.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/.exec(t);
  if (hex !== null) {
    const h = hex[1] as string;
    const long = h.length <= 4 ? [...h].map((c) => c + c).join('') : h;
    const n = (i: number): number => parseInt(long.slice(i * 2, i * 2 + 2), 16);
    return { r: n(0), g: n(1), b: n(2), a: long.length === 8 ? n(3) / 255 : 1 };
  }
  const fn = /^rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)(?:\s*[,/]\s*([\d.]+)(%?))?\s*\)$/.exec(t);
  if (fn === null) return null;
  const ch = (v: string | undefined): number => Math.max(0, Math.min(255, Math.round(Number(v))));
  const alpha = fn[4] === undefined ? 1 : Number(fn[4]) / (fn[5] === '%' ? 100 : 1);
  const out = { r: ch(fn[1]), g: ch(fn[2]), b: ch(fn[3]), a: Math.max(0, Math.min(1, alpha)) };
  return [out.r, out.g, out.b, out.a].every(Number.isFinite) ? out : null;
}

const NONE = /^(none|transparent)$/i;

/** A shadow `x y blur colour` (lengths in page units, `px` allowed), null for `none`, or undefined when it cannot be read. */
function parseShadow(text: string): SheetShadow | null | undefined {
  const t = text.trim();
  if (NONE.test(t)) return null;
  const m = /^(-?[\d.]+)(?:px)?\s+(-?[\d.]+)(?:px)?\s+([\d.]+)(?:px)?\s+(.+)$/i.exec(t);
  if (m === null) return undefined;
  const x = Number(m[1]);
  const y = Number(m[2]);
  const blur = Number(m[3]);
  const c = parseColor(m[4] as string);
  if (c === null || ![x, y, blur].every((n) => Number.isFinite(n) && Math.abs(n) <= 200)) return undefined;
  return { x, y, blur, ramp: shadowRamp(c.r, c.g, c.b, c.a), color: `rgba(${c.r},${c.g},${c.b},${c.a})` };
}

/** How A4 and Letter sheets look under a theme's variables (design 10, "Sheet look"); a value that cannot be read keeps the default. */
export function sheetLookOf(vars: Readonly<Record<string, string>>): SheetLook {
  const d = DEFAULT_SHEET_LOOK;
  const text = (name: string): string | undefined => {
    const v = vars[`--ib-sheet-${name}`];
    return typeof v === 'string' && v.trim() !== '' ? v.trim() : undefined;
  };
  const colour = (name: string, fallback: string): string => {
    const v = text(name);
    return v !== undefined && !NONE.test(v) ? v : fallback;
  };
  const optional = (name: string, fallback: string | null): string | null => {
    const v = text(name);
    return v === undefined ? fallback : NONE.test(v) ? null : v;
  };
  const shadowText = text('shadow');
  const shadow = shadowText === undefined ? undefined : parseShadow(shadowText);
  return {
    fill: colour('fill', d.fill),
    backdrop: colour('backdrop', d.backdrop),
    shadow: shadow === undefined ? d.shadow : shadow,
    edge: optional('edge', d.edge),
    label: optional('label', d.label),
  };
}
