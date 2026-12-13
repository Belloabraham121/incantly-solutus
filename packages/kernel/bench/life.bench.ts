/**
 * Life budgets (docs/features/biology/cells, docs/features/chemistry/solutions), Node column.
 *
 * One pH root under 0.2 ms. 200 titration roots under 1 ms. One cell under 2 ms. One volume rate
 * under 0.5 ms. The numeric gates are the same ones the design names: acetic 2.875, 4.745 and
 * 8.634, strong 0.100 M at 1 and 13, osmosis and the wall within 1%, logistic growth within 0.5%,
 * sarcomere force T0 on 2.05–2.2 μm.
 *
 * Run: `npx vitest run --config packages/kernel/bench/vitest.config.ts packages/kernel/bench/life.bench.ts`.
 */
import { performance } from 'node:perf_hooks';
import { describe, expect, it } from 'vitest';
import { ACETIC_KA, titrationPh, titrationPoints, weakAcidPh, strongAcidPh, strongBasePh } from '../src/biology/acid';
import { LP_A, N_ISO, V_REF, WALL_EPS, equilibriumVolume, makeCell, volumeRate } from '../src/biology/cell';
import type { VolumeLaw } from '../src/biology/cell';
import { hardyWeinberg, logisticAt, sarcomereForce } from '../src/biology/closed';

const mean = (run: () => void, n: number): number => {
  for (let i = 0; i < 20; i++) run();
  const t0 = performance.now();
  for (let i = 0; i < n; i++) run();
  return (performance.now() - t0) / n;
};

describe('life benchmarks', () => {
  it('acetic acid, half equivalence, equivalence, and the strong limits', () => {
    expect(Math.abs(weakAcidPh(ACETIC_KA, 0.1) - 2.875)).toBeLessThanOrEqual(0.01);
    const spec = { ka: ACETIC_KA, conc: 0.1, va: 1, titrant: 0.05 };
    expect(Math.abs((titrationPh(spec, 1) as number) - 4.745)).toBeLessThanOrEqual(0.01);
    expect(Math.abs((titrationPh(spec, 2) as number) - 8.634)).toBeLessThanOrEqual(0.001);
    expect(Math.abs(strongAcidPh(0.1) - 1)).toBeLessThanOrEqual(0.001);
    expect(Math.abs(strongBasePh(0.1) - 13)).toBeLessThanOrEqual(0.001);
    const points = titrationPoints(spec, 5);
    expect(points).toHaveLength(5);
    expect(Math.abs((points?.[2] as number) - 8.634)).toBeLessThanOrEqual(0.001);
  });

  it('one pH root is under 0.2 ms and 200 titration roots are under 1 ms', () => {
    let sink = 0;
    const one = mean(() => {
      sink += weakAcidPh(ACETIC_KA, 0.1);
    }, 2000);
    expect(one).toBeLessThan(0.2);
    const spec = { ka: ACETIC_KA, conc: 0.1, va: 1, titrant: 0.05 };
    titrationPoints(spec, 200);
    const t0 = performance.now();
    const curve = titrationPoints(spec, 200);
    const elapsed = performance.now() - t0;
    expect(curve).toHaveLength(200);
    expect(elapsed).toBeLessThan(1);
    expect(sink).not.toBe(0);
  });

  it('one cell is under 2 ms and one volume rate is under 0.5 ms', () => {
    let sink = 0;
    const cold = mean(() => {
      const cell = makeCell({ species: 'plant', osmolarity: 220, r: 2.2, x: 0, y: 0, atp: 1 });
      if (typeof cell !== 'string') sink += cell.volume;
    }, 400);
    expect(cold).toBeLessThan(2);
    const law: VolumeLaw = { n: N_ISO, out: 220, v0: V_REF, k: LP_A, wall: true, eps: WALL_EPS };
    const frame = mean(() => {
      sink += volumeRate(1.2, law);
    }, 4000);
    expect(frame).toBeLessThan(0.5);
    expect(sink).not.toBe(0);
  });

  it('osmosis, the wall, logistic growth and the sarcomere plateau', () => {
    const animal = equilibriumVolume({ n: N_ISO, out: 200, v0: V_REF, k: LP_A, wall: false, eps: WALL_EPS });
    expect(Math.abs(animal.volume - 1.5) / 1.5).toBeLessThan(0.01);
    expect(animal.condition).toBe('intact');
    const plant = equilibriumVolume({ n: N_ISO, out: 200, v0: V_REF, k: LP_A, wall: true, eps: WALL_EPS });
    const residual = N_ISO / plant.volume - 200 - (WALL_EPS * (plant.volume - V_REF)) / V_REF;
    expect(Math.abs(residual)).toBeLessThan(1e-6);
    const half = Math.log(3) / 0.35;
    expect(Math.abs(logisticAt(1, 0.35, 4, half) - 2) / 2).toBeLessThan(0.005);
    expect(sarcomereForce(2.1)).toBe(1);
    expect(sarcomereForce(2.05)).toBe(1);
    expect(sarcomereForce(2.2)).toBe(1);
    expect(sarcomereForce(2.4) as number).toBeLessThan(1);
    const hw = hardyWeinberg(0.3);
    expect(hw && hw.aa + hw.ab + hw.bb).toBeCloseTo(1, 12);
  });
});
