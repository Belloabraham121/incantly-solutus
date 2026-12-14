import { describe, expect, it } from 'vitest';
import {
  createHeadlessApp,
  currencySymbolFor,
  exportFigure,
  formatAxisTick,
  parseAxisDirective,
} from '../src/index';

describe('axis number types & @xaxis/@yaxis directives', () => {
  it('resolves currency codes and custom symbols', () => {
    expect(currencySymbolFor('USD')).toBe('$');
    expect(currencySymbolFor('gbp')).toBe('£');
    expect(currencySymbolFor('NGN')).toBe('₦');
    expect(currencySymbolFor('EUR')).toBe('€');
    expect(currencySymbolFor('₵')).toBe('₵');
  });

  it('formats ticks for every supported number type', () => {
    expect(formatAxisTick(34500, 5000, { kind: 'currency', code: 'USD', symbol: '$' })).toBe('$34,500');
    expect(formatAxisTick(0, 5000, { kind: 'currency', code: 'USD', symbol: '$' })).toBe('$0');
    expect(formatAxisTick(1200, 200, { kind: 'currency', code: 'GBP', symbol: '£' })).toBe('£1,200');
    expect(formatAxisTick(1_500_000, 500_000, { kind: 'currency', code: 'NGN', symbol: '₦' })).toBe('₦1.5M');
    expect(formatAxisTick(-250, 50, { kind: 'currency', code: 'EUR', symbol: '€' })).toBe('−€250');

    expect(formatAxisTick(25, 5, { kind: 'percent' })).toBe('25%');
    expect(formatAxisTick(0, 5, { kind: 'percent' })).toBe('0%');

    expect(formatAxisTick(2_500_000, 500_000, { kind: 'compact' })).toBe('2.5M');
    expect(formatAxisTick(15_000, 5_000, { kind: 'compact' })).toBe('15k');

    expect(formatAxisTick(Math.PI, Math.PI / 2, { kind: 'pi' })).toBe('π');
    expect(formatAxisTick(Math.PI / 2, Math.PI / 2, { kind: 'pi' })).toBe('π/2');

    expect(formatAxisTick(1500000, 100000, { kind: 'scientific' })).toBe('1.5e6');

    expect(formatAxisTick(10, 5, { kind: 'unit', unit: 'yr' })).toBe('10 yr');
    expect(formatAxisTick(37, 1, { kind: 'unit', unit: '°C' })).toBe('37°C');
  });

  it('parses @xaxis and @yaxis directives in kernel and renders them into SVG export', async () => {
    const app = createHeadlessApp({
      mode: 'graphing',
      script: [
        '@view -1 11 -2000 12000',
        '@xaxis unit "yr" "Year"',
        '@yaxis currency NGN "Amount (NGN)"',
        'f(x) = 1000 * x',
      ].join('\n'),
      size: { width: 520, height: 320 },
    });

    expect(parseAxisDirective(app.figure.directive('xaxis'))).toEqual({
      format: { kind: 'unit', unit: 'yr' },
      label: 'Year',
    });
    expect(parseAxisDirective(app.figure.directive('yaxis'))).toEqual({
      format: { kind: 'currency', code: 'NGN', symbol: '₦' },
      label: 'Amount (NGN)',
    });

    const exported = await exportFigure(app, { format: 'svg', width: 520, height: 320 });
    expect(exported.ok).toBe(true);
    if (exported.ok) {
      const svg = exported.text as string;
      expect(svg).toContain('₦');
      expect(svg).toContain('yr');
      expect(svg).toContain('Year');
      expect(svg).toContain('Amount (NGN)');
    }
  });

  it('rejects invalid @xaxis / @yaxis directives cleanly', () => {
    const app = createHeadlessApp({ mode: 'graphing' });
    const [badKind] = app.run('@yaxis banana');
    expect(badKind?.ok).toBe(false);
    const [missingCurrency] = app.run('@yaxis currency');
    expect(missingCurrency?.ok).toBe(false);
    const [okLabel] = app.run('@xaxis label "Time"');
    expect(okLabel?.ok).toBe(true);
  });
});
