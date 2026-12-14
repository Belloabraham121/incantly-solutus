/**
 * Axis number-type formatting and `@xaxis` / `@yaxis` directive parsing.
 * Pure, zero-dependency formatting that runs only on visible tick labels.
 */
import { tickText } from './viewport';

export type AxisNumberFormat =
  | { readonly kind: 'number' }
  | { readonly kind: 'currency'; readonly code: string; readonly symbol: string }
  | { readonly kind: 'percent' }
  | { readonly kind: 'compact' }
  | { readonly kind: 'pi' }
  | { readonly kind: 'scientific' }
  | { readonly kind: 'unit'; readonly unit: string };

export interface AxisSpec {
  readonly format: AxisNumberFormat;
  readonly label?: string;
}

const CURRENCY_SYMBOLS: Readonly<Record<string, string>> = {
  USD: '$',
  GBP: '£',
  NGN: '₦',
  EUR: '€',
  JPY: '¥',
  CNY: '¥',
  CAD: 'CA$',
  AUD: 'A$',
  INR: '₹',
  ZAR: 'R',
  KES: 'KSh ',
  GHS: '₵',
  CHF: 'CHF ',
  BRL: 'R$',
  KRW: '₩',
  MXN: 'MX$',
  BTC: '₿',
};

export function currencySymbolFor(codeOrSymbol: string): string {
  const trimmed = codeOrSymbol.trim();
  const upper = trimmed.toUpperCase();
  return CURRENCY_SYMBOLS[upper] ?? trimmed;
}

/** Parses the words of `@xaxis ...` or `@yaxis ...` into an `AxisSpec`. */
export function parseAxisDirective(words: readonly string[] | undefined): AxisSpec | undefined {
  if (!words || words.length === 0) return undefined;
  const kind = words[0];
  switch (kind) {
    case 'number':
      return { format: { kind: 'number' }, ...(words[1] ? { label: words[1] } : {}) };
    case 'compact':
      return { format: { kind: 'compact' }, ...(words[1] ? { label: words[1] } : {}) };
    case 'percent':
      return { format: { kind: 'percent' }, ...(words[1] ? { label: words[1] } : {}) };
    case 'pi':
      return { format: { kind: 'pi' }, ...(words[1] ? { label: words[1] } : {}) };
    case 'scientific':
      return { format: { kind: 'scientific' }, ...(words[1] ? { label: words[1] } : {}) };
    case 'currency': {
      const raw = words[1]?.trim();
      if (!raw) return undefined;
      return {
        format: { kind: 'currency', code: raw.toUpperCase(), symbol: currencySymbolFor(raw) },
        ...(words[2] ? { label: words[2] } : {}),
      };
    }
    case 'unit': {
      const unit = words[1]?.trim();
      if (!unit) return undefined;
      return {
        format: { kind: 'unit', unit },
        ...(words[2] ? { label: words[2] } : {}),
      };
    }
    case 'label':
      return words[1] ? { format: { kind: 'number' }, label: words[1] } : undefined;
    default:
      return undefined;
  }
}

function addCommas(numStr: string): string {
  const [intPart, decPart] = numStr.split('.');
  const grouped = (intPart ?? '').replace(/\B(?=(\d{3})+(?!\d))/g, ',');
  return decPart !== undefined ? `${grouped}.${decPart}` : grouped;
}

function cleanFixed(absVal: number, maxDecimals: number): string {
  const s = absVal.toFixed(maxDecimals);
  if (!s.includes('.')) return s;
  return s.replace(/\.?0+$/, '');
}

function formatCompactAbs(absVal: number, step: number): string {
  if (absVal >= 1e12) return `${cleanFixed(absVal / 1e12, 2)}T`;
  if (absVal >= 1e9) return `${cleanFixed(absVal / 1e9, 2)}B`;
  if (absVal >= 1e6) return `${cleanFixed(absVal / 1e6, 2)}M`;
  if (absVal >= 1e3) return `${cleanFixed(absVal / 1e3, 2)}k`;
  const digits = Math.max(0, Math.min(4, -Math.floor(Math.log10(Math.max(step, 1e-12)))));
  return cleanFixed(absVal, digits);
}

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y > 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x === 0 ? 1 : x;
}

function formatPi(v: number): string {
  if (Math.abs(v) < 1e-12) return '0';
  const k = v / Math.PI;
  const near = Math.round(k * 12) / 12;
  if (Math.abs(k - near) > 1e-6) return v.toPrecision(3).replace('-', '−');
  const num = Math.round(near * 12);
  const den = 12 / gcd(Math.abs(num), 12);
  const n = num / (12 / den);
  const sign = n < 0 ? '−' : '';
  const absN = Math.abs(n);
  if (den === 1) return absN === 1 ? `${sign}π` : `${sign}${absN}π`;
  return absN === 1 ? `${sign}π/${den}` : `${sign}${absN}π/${den}`;
}

/** Formats a single axis tick value according to its `AxisNumberFormat`. */
export function formatAxisTick(v: number, step: number, format?: AxisNumberFormat): string {
  if (!format || format.kind === 'number') {
    return tickText(v, step);
  }
  const isZero = Math.abs(v) < Math.max(step * 1e-9, 1e-15);
  const sign = !isZero && v < 0 ? '−' : '';
  const absVal = isZero ? 0 : Math.abs(v);

  switch (format.kind) {
    case 'compact':
      return isZero ? '0' : `${sign}${formatCompactAbs(absVal, step)}`;
    case 'currency': {
      const sym = format.symbol;
      if (isZero) return `${sym}0`;
      if (absVal >= 1e6) return `${sign}${sym}${formatCompactAbs(absVal, step)}`;
      const digits = Math.max(0, Math.min(2, -Math.floor(Math.log10(Math.max(step, 1e-12)))));
      return `${sign}${sym}${addCommas(cleanFixed(absVal, digits))}`;
    }
    case 'percent': {
      if (isZero) return '0%';
      const digits = Math.max(0, Math.min(4, -Math.floor(Math.log10(Math.max(step, 1e-12)))));
      return `${sign}${cleanFixed(absVal, digits)}%`;
    }
    case 'pi':
      return formatPi(isZero ? 0 : v);
    case 'scientific':
      if (isZero) return '0';
      return v.toExponential(1).replace('e+', 'e').replace('-', '−');
    case 'unit': {
      const u = format.unit;
      const sep = u.startsWith('°') || u.startsWith('%') ? '' : ' ';
      if (isZero) return `0${sep}${u}`;
      const digits = Math.max(0, Math.min(4, -Math.floor(Math.log10(Math.max(step, 1e-12)))));
      const num = absVal >= 1e6 ? formatCompactAbs(absVal, step) : addCommas(cleanFixed(absVal, digits));
      return `${sign}${num}${sep}${u}`;
    }
  }
}

/** Grid step for π-formatted axes (π/6, π/4, π/2, π, 2π, …). */
export function piGridStep(ppu: number, target = 90): { major: number; minor: number } {
  const raw = target / ppu;
  const fractions = [1 / 6, 1 / 4, 1 / 2, 1, 2];
  for (const f of fractions) {
    const step = f * Math.PI;
    if (step >= raw) return { major: step, minor: step / 2 };
  }
  let mult = 4;
  while (mult * Math.PI < raw && mult < 1e9) mult *= 2;
  return { major: mult * Math.PI, minor: (mult / 2) * Math.PI };
}
