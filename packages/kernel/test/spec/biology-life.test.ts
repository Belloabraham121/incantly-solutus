/**
 * The first life slice: acid on the existing water, one cell on the solver, plant shapes from the
 * solids that already exist, and the closed forms. Chi-square is ChiSquaredTest.
 */
import { describe, expect, it } from 'vitest';
import {
  ACETIC_KA, BOIL_K, FREEZE_K, KW, phRead, strongAcidPh, strongBasePh, titrationPh, weakAcidPh,
} from '../../src/biology/acid';
import { CHANNEL_PA, LP_A, N_ISO, V_REF, WALL_EPS, equilibriumVolume, makeCell, volumeRate } from '../../src/biology/cell';
import { hardyWeinberg, logisticAt, punnett, sarcomereForce } from '../../src/biology/closed';
import {
  CommandRegistry, Figure, geometry, registerAnimation, registerFunctions, registerLists, registerNumbers, registerPhysics, registerSheet, registerSpace, registerStatistics,
} from '../../src/index';

const REG = (() => {
  const r = new CommandRegistry();
  geometry.registerGeometry(r);
  registerNumbers(r);
  registerFunctions(r);
  registerAnimation(r);
  registerLists(r);
  registerSpace(r);
  registerStatistics(r);
  registerPhysics(r);
  registerSheet(r);
  return r;
})();

const figure = (): Figure => new Figure({ commands: REG });

function apply(fig: Figure, lines: readonly string[]): void {
  for (const l of lines) {
    const r = fig.apply(l);
    if (!r.ok) throw new Error(`${l}: ${r.message}`);
  }
}

const num = (fig: Figure, name: string): number => {
  const v = fig.value(name);
  if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`${name} is ${String(v)}`);
  return v;
};

const seek = (fig: Figure, t: number): void => {
  fig.setClock(t);
  for (let k = 0; k < 40 && fig.driversNeedFrames(); k++) fig.flush(true);
};

describe('acid on the existing water', () => {
  it('acetic acid, the half-equivalence point and the equivalence point', () => {
    expect(Math.abs(weakAcidPh(ACETIC_KA, 0.1) - 2.875)).toBeLessThanOrEqual(0.01);
    const spec = { ka: ACETIC_KA, conc: 0.1, va: 1, titrant: 0.05 };
    const half = titrationPh(spec, 1);
    const eq = titrationPh(spec, 2);
    expect(half).toBeTypeOf('number');
    expect(eq).toBeTypeOf('number');
    expect(Math.abs((half as number) - 4.745)).toBeLessThanOrEqual(0.01);
    expect(Math.abs((eq as number) - 8.634)).toBeLessThanOrEqual(0.001);
  });

  it('a strong acid is pH 1 and a strong base is pH 13 at 0.100 M', () => {
    expect(Math.abs(strongAcidPh(0.1) - 1)).toBeLessThanOrEqual(0.001);
    expect(Math.abs(strongBasePh(0.1) - 13)).toBeLessThanOrEqual(0.001);
  });

  it('the water value keeps density 1 and shows the pH', () => {
    const f = figure();
    apply(f, ['acid = Water(0, ka = 1.8e-5, conc = 0.1)', 'ph = acid.ph']);
    const water = f.value('acid') as { schema: string; density: number; level: number };
    expect(water).toMatchObject({ schema: 'Water', density: 1, level: 0 });
    expect(Math.abs(num(f, 'ph') - 2.875)).toBeLessThanOrEqual(0.01);
  });

  it('a titration sample hits the same three points', () => {
    const f = figure();
    apply(f, ['acid = Water(0, ka = 1.8e-5, conc = 0.1, va = 1, titrant = 0.05)', 'curve = Titration(acid, "titration", 5)']);
    const curve = f.value('curve') as number[];
    expect(curve).toHaveLength(5);
    expect(Math.abs((curve[0] as number) - 2.875)).toBeLessThanOrEqual(0.01);
    expect(Math.abs((curve[1] as number) - 4.745)).toBeLessThanOrEqual(0.01);
    expect(Math.abs((curve[2] as number) - 8.634)).toBeLessThanOrEqual(0.001);
  });

  it('ka and kb together are refused, and 201 points is the limit', () => {
    const f = figure();
    const both = f.apply('w = Water(0, ka = 1e-5, kb = 1e-5)');
    expect(both.ok).toBe(false);
    apply(f, ['acid = Water(0, ka = 1.8e-5, conc = 0.1)']);
    const over = f.apply('s = Titration(acid, "titration", 201)');
    expect(over.ok).toBe(false);
    if (!over.ok) expect(over.kind).toBe('limit');
  });

  it('phase follows the temperature and a boundary is only a notice', () => {
    const f = figure();
    apply(f, ['ice = Water(0, temp = 273)', 'solid = ice.phase']);
    expect(f.value('solid')).toBe('solid');
    const edge = f.apply('melt = Water(0, temp = 273.15)');
    expect(edge.ok).toBe(true);
    if (edge.ok) expect(edge.notices.map((n) => n.kind)).toContain('phase_boundary');
    apply(f, ['liquid = melt.phase', 'steam = Water(0, temp = 373.12)', 'gas = steam.phase']);
    expect(f.value('liquid')).toBe('liquid');
    expect(f.value('gas')).toBe('gas');
    expect(FREEZE_K).toBe(273.15);
    expect(BOIL_K).toBe(373.12);
  });

  it('a buffer with salt above 0.1 carries the shortcut notice', () => {
    const f = figure();
    const line = f.apply('buf = Water(0, ka = 1.8e-5, conc = 0.1, salt = 0.2)');
    expect(line.ok).toBe(true);
    if (line.ok) expect(line.notices.map((n) => n.kind)).toContain('henderson_hasselbalch');
    apply(f, ['ph = buf.ph']);
    const want = -Math.log10(ACETIC_KA) + Math.log10(0.2 / 0.1);
    expect(Math.abs(num(f, 'ph') - want)).toBeLessThan(1e-9);
    expect(phRead({ ka: ACETIC_KA, conc: 0.05, salt: 0.05 })?.shortcut).toBe(false);
  });

  it('plain water is unchanged: density 1 and no pH', () => {
    const f = figure();
    apply(f, ['w = Water(0)']);
    expect(f.value('w')).toMatchObject({ schema: 'Water', density: 1, level: 0 });
    expect(f.apply('ph = w.ph').ok).toBe(true);
    expect(f.get('ph')?.cell.defined).toBe(false);
  });
});

describe('one cell', () => {
  it('an animal cell settles on n/c_out, and the membrane amount on c_out times that volume', () => {
    const f = figure();
    apply(f, [
      'c = Cell("animal", osmolarity = 200)',
      'V = state(1)',
      "V' = c.flow(V)",
      'm = state(50)',
      "m' = c.pA * (c.out - m / V)",
    ]);
    expect(f.problems()).toEqual([]);
    seek(f, 8);
    const volume = num(f, 'V');
    const amount = num(f, 'm');
    expect(Math.abs(volume - 1.5) / 1.5).toBeLessThan(0.01);
    expect(Math.abs(amount - 200 * volume) / (200 * volume)).toBeLessThan(0.01);
    expect(f.value('c')).toMatchObject({ condition: 'intact', pumpNa: -3, pumpK: 2, pumpAtp: -1 });
  });

  it('a plant wall settles within 1% of the pressure balance', () => {
    const law = { n: N_ISO, out: 200, v0: V_REF, k: LP_A, wall: true, eps: WALL_EPS };
    let lo = V_REF;
    let hi = N_ISO / 200;
    for (let i = 0; i < 80; i++) {
      const mid = (lo + hi) / 2;
      const residual = N_ISO / mid - 200 - (WALL_EPS * (mid - V_REF)) / V_REF;
      if (residual > 0) lo = mid;
      else hi = mid;
    }
    const root = (lo + hi) / 2;
    const got = equilibriumVolume(law).volume;
    expect(Math.abs(got - root) / root).toBeLessThan(0.01);
    expect(Math.abs(volumeRate(got, law))).toBeLessThan(1e-6);
  });

  it('past 1.8 reference volumes the cell is lysed and the rate is 0', () => {
    const made = makeCell({ species: 'animal', osmolarity: 100, r: 2, x: 0, y: 0, atp: 1 });
    if (typeof made === 'string') throw new Error(made);
    expect(made.condition).toBe('lysed');
    expect(made.volume).toBeCloseTo(1.8, 6);
    expect(volumeRate(1.9, { n: made.n, out: made.out, v0: made.v0, k: LP_A, wall: false, eps: WALL_EPS })).toBe(0);
    const f = figure();
    apply(f, ['c = Cell("animal", osmolarity = 100)', 'V = state(1)', "V' = c.flow(V)"]);
    seek(f, 8);
    const volume = num(f, 'V');
    expect(volume).toBeGreaterThan(1.7);
    expect(volume).toBeLessThan(1.85);
  });

  it('the channel equilibrium is c_out times volume, and one pump cycle is −3, +2, −1', () => {
    const made = makeCell({ species: 'animal', osmolarity: 300, r: 2, x: 0, y: 0, atp: 1 });
    if (typeof made === 'string') throw new Error(made);
    expect(made.mEq).toBeCloseTo(made.out * made.volume, 6);
    expect(made.pumpNa).toBe(-3);
    expect(made.pumpK).toBe(2);
    expect(made.pumpAtp).toBe(-1);
    const quiet = makeCell({ species: 'animal', osmolarity: 300, r: 2, x: 0, y: 0, atp: 0 });
    if (typeof quiet === 'string') throw new Error(quiet);
    expect(quiet.pumpNa).toBe(0);
    expect(quiet.pumpAtp).toBe(0);
  });

  it('presets: a plant has chloroplasts and a wall, a red cell has neither, a bacterium has a nucleoid', () => {
    const plant = makeCell({ species: 'plant', osmolarity: 300, r: 2, x: 0, y: 0, atp: 1 });
    const rbc = makeCell({ species: 'rbc', osmolarity: 300, r: 2, x: 0, y: 0, atp: 1 });
    const bug = makeCell({ species: 'bacterium', osmolarity: 300, r: 2, x: 0, y: 0, atp: 1 });
    if (typeof plant === 'string' || typeof rbc === 'string' || typeof bug === 'string') throw new Error('preset');
    expect(plant.wall).toBe(true);
    expect(plant.organs.some((o) => o.kind === 'chloroplast')).toBe(true);
    expect(rbc.organs).toHaveLength(0);
    expect(rbc.wall).toBe(false);
    expect(bug.wall).toBe(true);
    expect(bug.organs.map((o) => o.kind)).toEqual(['nucleoid']);
  });

  it('the spreadsheet Cell and the living Cell are different forms', () => {
    const f = figure();
    apply(f, ['@sheet 4 4', 'A1 = 7', 'sheetCell = Cell(1, 1)', 'life = Cell("animal")']);
    expect(num(f, 'sheetCell')).toBe(7);
    expect(f.value('life')).toMatchObject({ schema: 'Life', species: 'animal' });
  });
});

describe('plant shapes and closed forms', () => {
  it('a stem, a root and a leaf are the solids that already exist', () => {
    const f = figure();
    apply(f, [
      'stem = Cylinder((0, 0, 0), (0, 0, 3.2), 0.45)',
      'root = Cone((0, 0, 0), (0, 0, -1.6), 0.9)',
      'leaf = Ellipse((-2, 1.6), (2, 1.6), 2.6)',
    ]);
    expect(f.get('stem')?.type).toBe('Cylinder');
    expect(f.get('root')?.type).toBe('Cone');
    expect(f.get('leaf')?.type).toBe('Conic');
  });

  it('an eye is two spheres and a sugar ring is a six-vertex polygon', () => {
    const f = figure();
    apply(f, [
      'globe = Sphere((0, 0, 0), 1.2)',
      'lens = Sphere((0, 0, 0.85), 0.42)',
      'ring = Polygon((6.7, -3), (6.1, -1.961), (4.9, -1.961), (4.3, -3), (4.9, -4.039), (6.1, -4.039))',
    ]);
    expect(f.get('globe')?.type).toBe('Sphere');
    expect(f.get('lens')?.type).toBe('Sphere');
    const ring = f.value('ring') as { pts: readonly unknown[] };
    expect(ring.pts).toHaveLength(6);
  });

  it('Hardy–Weinberg is exact and logistic growth is the closed form within 0.5%', () => {
    const g = hardyWeinberg(0.6);
    if (!g) throw new Error('allele');
    expect(g.aa + g.ab + g.bb).toBeCloseTo(1, 12);
    expect(g.aa).toBeCloseTo(0.36, 12);
    expect(g.ab).toBeCloseTo(0.48, 12);
    expect(g.bb).toBeCloseTo(0.16, 12);
    const t = Math.log(3) / 0.35;
    const n = logisticAt(1, 0.35, 4, t);
    expect(Math.abs(n - 2) / 2).toBeLessThan(0.005);
    const f = figure();
    apply(f, ['genes = Allele(0.6)', 'aa = genes.aa', 'pop = Grow(1, 0.35, 4)']);
    expect(num(f, 'aa')).toBeCloseTo(0.36, 12);
    const pop = f.value('pop') as { call1: (t: number) => number };
    expect(Math.abs(pop.call1(t) - 2) / 2).toBeLessThan(0.005);
  });

  it('sarcomere force is T0 on the plateau and lower above 2.2 μm', () => {
    expect(sarcomereForce(2.1)).toBe(1);
    expect(sarcomereForce(2.05)).toBe(1);
    expect(sarcomereForce(2.2)).toBe(1);
    const above = sarcomereForce(2.4);
    expect(above).toBeTypeOf('number');
    expect(above as number).toBeLessThan(1);
    const f = figure();
    apply(f, ['muscle = Sarcomere(2.1)', 'force = muscle.force']);
    expect(num(f, 'force')).toBe(1);
    expect(f.apply('low = Sarcomere(1.5)').ok).toBe(false);
  });

  it('a Punnett square sums to 1 and the chi-square is the existing test', () => {
    const cells = punnett('Aa', 'Aa');
    if (!Array.isArray(cells)) throw new Error(cells);
    expect(cells).toEqual([0.25, 0.25, 0.25, 0.25]);
    expect(cells.reduce((s, p) => s + p, 0)).toBeCloseTo(1, 12);
    const f = figure();
    apply(f, ['square = Punnett("Aa", "Aa")', 'chi = ChiSquaredTest([28, 22, 24, 26], [25, 25, 25, 25])', 'stat = chi.statistic']);
    const square = f.value('square') as number[];
    expect(square.reduce((s, p) => s + p, 0)).toBeCloseTo(1, 12);
    const observed = [28, 22, 24, 26];
    const statistic = observed.reduce((s, o) => s + ((o - 25) ** 2) / 25, 0);
    expect(num(f, 'stat')).toBeCloseTo(statistic, 9);
    expect(KW).toBe(1e-14);
    expect(CHANNEL_PA).toBeGreaterThan(0);
  });
});
