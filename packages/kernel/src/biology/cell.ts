/**
 * One cell (docs/features/biology/cells). The picture is a preset and an organelle recipe built once.
 * Volume and the membrane amount are rates on `clock/solver.ts`: `V' = c.flow(V)` and
 * `m' = c.pA * (c.out - m / V)`. This file does not integrate them.
 *
 * Teaching constants, written here because the papers do not fix a classroom scale: reference volume 1,
 * impermeant amount 300, outside concentration = the osmolarity, RT = 1, Lp·A = 0.02, wall modulus 3,
 * channel p·A = 2. Lysed means the volume would pass 1.8, and the rate is then 0.
 * `language/cells.ts` is a spreadsheet address and is not used here.
 */
import { StateMachine } from '../contracts/state-machine';
import type { MachineTable } from '../contracts/state-machine';

export type Species = 'animal' | 'plant' | 'plant-guard' | 'macrophage' | 'bacterium' | 'rbc';
export type LifeState = 'intact' | 'lysed';

export const SPECIES: readonly Species[] = ['animal', 'plant', 'plant-guard', 'macrophage', 'bacterium', 'rbc'];
export const V_REF = 1;
export const N_ISO = 300;
/** Lp·A, with RT = 1 already folded into the rate as a factor of 1. */
export const LP_A = 0.02;
export const WALL_EPS = 3;
export const CHANNEL_PA = 2;
export const LYSE_AT = 1.8;

export const LIFE_MACHINE: MachineTable<LifeState, 'swell'> = {
  intact: { swell: 'lysed' },
  lysed: {},
};

export interface Organelle {
  readonly kind: 'nucleus' | 'mitochondria' | 'chloroplast' | 'vacuole' | 'nucleoid';
  /** Place and radius as fractions of the drawn radius. */
  readonly x: number;
  readonly y: number;
  readonly s: number;
}

const RECIPE: Readonly<Record<Species, readonly Organelle[]>> = {
  animal: [
    { kind: 'nucleus', x: -0.12, y: 0.06, s: 0.38 },
    { kind: 'mitochondria', x: 0.42, y: -0.28, s: 0.16 },
    { kind: 'mitochondria', x: 0.28, y: 0.36, s: 0.13 },
  ],
  plant: [
    { kind: 'vacuole', x: 0, y: 0, s: 0.46 },
    { kind: 'nucleus', x: -0.28, y: 0.22, s: 0.2 },
    { kind: 'chloroplast', x: 0.46, y: -0.22, s: 0.14 },
    { kind: 'chloroplast', x: -0.42, y: -0.28, s: 0.13 },
    { kind: 'chloroplast', x: 0.16, y: 0.5, s: 0.12 },
  ],
  'plant-guard': [
    { kind: 'vacuole', x: 0, y: 0, s: 0.4 },
    { kind: 'nucleus', x: -0.2, y: 0.1, s: 0.18 },
    { kind: 'chloroplast', x: 0.34, y: 0.22, s: 0.12 },
    { kind: 'chloroplast', x: -0.3, y: -0.2, s: 0.12 },
  ],
  macrophage: [
    { kind: 'nucleus', x: 0.05, y: 0, s: 0.34 },
    { kind: 'mitochondria', x: -0.4, y: 0.22, s: 0.12 },
  ],
  bacterium: [{ kind: 'nucleoid', x: 0, y: 0, s: 0.42 }],
  rbc: [],
};

const WALL: Readonly<Record<Species, boolean>> = {
  animal: false, plant: true, 'plant-guard': true, macrophage: false, bacterium: true, rbc: false,
};

/** Drawn width over height. A red cell is a flat disc. A bacterium is a rod. */
const ASPECT: Readonly<Record<Species, number>> = {
  animal: 1, plant: 1, 'plant-guard': 0.72, macrophage: 1, bacterium: 1.8, rbc: 0.62,
};

export function isSpecies(v: string): v is Species {
  return (SPECIES as readonly string[]).includes(v);
}

export interface CellRequest {
  readonly species: Species;
  readonly osmolarity: number;
  /** Guard cells only: scales the impermeant amount, from 0.2 to 3. */
  readonly solute?: number;
  readonly r: number;
  readonly x: number;
  readonly y: number;
  /** ATP available for one pump cycle. Below 1, the cycle does not run. */
  readonly atp: number;
}

export interface RateFn {
  readonly arity: 1;
  readonly ret: 'Number';
  call(x: number): number;
  call1(x: number): number;
}

export interface LifeValue {
  readonly schema: 'Life';
  readonly species: Species;
  readonly x: number;
  readonly y: number;
  readonly r: number;
  readonly aspect: number;
  readonly wall: boolean;
  readonly organs: readonly Organelle[];
  readonly v0: number;
  readonly n: number;
  readonly out: number;
  /** Equilibrium volume. The film's `V` is a state; this is the value it settles to. */
  readonly volume: number;
  readonly condition: LifeState;
  readonly m0: number;
  readonly mEq: number;
  readonly pA: number;
  readonly pumpNa: number;
  readonly pumpK: number;
  readonly pumpAtp: number;
  readonly flow: RateFn;
}

export interface VolumeLaw {
  readonly n: number;
  readonly out: number;
  readonly v0: number;
  readonly k: number;
  readonly wall: boolean;
  readonly eps: number;
}

/** dV/dt = Lp A (n/V − c_out − P). P is the wall pressure. Past 1.8 Vref the rate is 0. */
export function volumeRate(v: number, law: VolumeLaw): number {
  if (!(v > 0.001)) return law.k * law.n / 0.001;
  if (v > LYSE_AT * law.v0) return 0;
  const pull = law.n / v - law.out;
  const pressure = law.wall && v > law.v0 ? law.eps * (v - law.v0) / law.v0 : 0;
  return law.k * (pull - pressure);
}

/** The volume the rate settles to, and intact or lysed from {@link LIFE_MACHINE}. */
export function equilibriumVolume(law: VolumeLaw): { readonly volume: number; readonly condition: LifeState } {
  const open = law.n / law.out;
  let volume = open;
  if (law.wall && open > law.v0) {
    volume = open;
    for (let i = 0; i < 40; i++) {
      const f = law.n / volume - law.out - (law.eps * (volume - law.v0)) / law.v0;
      const fp = -law.n / (volume * volume) - law.eps / law.v0;
      if (!(fp !== 0)) break;
      const next = volume - f / fp;
      if (!(next > law.v0) || !Number.isFinite(next)) break;
      if (Math.abs(next - volume) <= 1e-12 * volume) {
        volume = next;
        break;
      }
      volume = next;
    }
  }
  const machine = new StateMachine(LIFE_MACHINE, 'intact');
  if (volume > LYSE_AT * law.v0) {
    machine.send('swell');
    return { volume: LYSE_AT * law.v0, condition: machine.state };
  }
  return { volume, condition: machine.state };
}

export function makeCell(req: CellRequest): LifeValue | string {
  if (!isSpecies(req.species)) return 'unknown species';
  if (!(req.osmolarity > 0) || !Number.isFinite(req.osmolarity)) return 'osmolarity must be above 0';
  if (!(req.r > 0) || !Number.isFinite(req.r)) return 'the radius must be above 0';
  let solute = 1;
  if (req.species === 'plant-guard') {
    solute = req.solute ?? 1;
    if (!(solute >= 0.2 && solute <= 3)) return 'the guard solute runs from 0.2 to 3';
  } else if (req.solute !== undefined) return 'solute is the guard-cell slider';
  const law: VolumeLaw = {
    n: N_ISO * solute,
    out: req.osmolarity,
    v0: V_REF,
    k: LP_A,
    wall: WALL[req.species],
    eps: WALL_EPS,
  };
  const settled = equilibriumVolume(law);
  const cycle = req.atp >= 1;
  const flow = (v: number): number => volumeRate(v, law);
  return {
    schema: 'Life',
    species: req.species,
    x: req.x,
    y: req.y,
    r: req.r,
    aspect: ASPECT[req.species],
    wall: law.wall,
    organs: RECIPE[req.species],
    v0: law.v0,
    n: law.n,
    out: law.out,
    volume: settled.volume,
    condition: settled.condition,
    m0: law.out * law.v0,
    mEq: law.out * settled.volume,
    pA: CHANNEL_PA,
    pumpNa: cycle ? -3 : 0,
    pumpK: cycle ? 2 : 0,
    pumpAtp: cycle ? -1 : 0,
    flow: { arity: 1, ret: 'Number', call: flow, call1: flow },
  };
}
