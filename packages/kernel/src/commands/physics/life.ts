/**
 * Life commands on the physics group, so geometry and the 3D app can draw them without a new mode
 * list: `Cell`, `Titration`, `Allele`, `Grow`, `Sarcomere`, `Punnett`.
 * The titration is not named Sample: that name is the random draw, and the studio opens the simulation strip for it.
 *
 * `Cell` is also the spreadsheet command. This file adds a form. A mode that allows physics sees
 * `Cell("plant")`; a mode that allows the sheet sees `Cell(1, 1)`.
 */
import { registerNotice } from '../../errors/notices';
import type { RuleCall } from '../../graph/registry';
import { registerFieldNames, registerFieldTyper } from '../../language/check';
import { registerFieldReader } from '../../language/compile';
import { registerValueText } from '../../language/runtime';
import type { CommandSpec, FormCheck, ParamSpec, Refusal } from '../../language/table';
import { T } from '../../language/types';
import type { Ty } from '../../language/types';
import { MAX_TITRATION, titrationPoints } from '../../biology/acid';
import type { AcidInput } from '../../biology/acid';
import { isSpecies, makeCell } from '../../biology/cell';
import type { LifeValue } from '../../biology/cell';
import { DESCEND_HI, PLATEAU_LO, hardyWeinberg, logistic, punnett, sarcomere } from '../../biology/closed';
import type { AlleleValue, GrowValue, SarcomereValue } from '../../biology/closed';
import { isWaterValue } from './liquid';
import type { WaterValue } from './liquid';

declare module '../../contracts/values' {
  interface AreaTypeNames {
    Life: true;
    Allele: true;
    Sarcomere: true;
  }
}

declare module '../../contracts/errors' {
  interface AreaNoticeKinds {
    hw_condition: true;
  }
}

const P = (name: string, type: string, extra: Partial<ParamSpec> = {}): ParamSpec => ({ name, type, ...extra });
const named = (name: string, type: string): ParamSpec => P(name, type, { optional: true, named: true });
const FN: Ty = { k: 'Function', ret: 'Number', arity: 1 };

const num = (v: unknown): number | undefined => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const text = (v: unknown): string | undefined => (typeof v === 'string' ? v : undefined);

const LIFE_FIELDS: Readonly<Record<string, Ty>> = {
  species: T.Text, r: T.Number, volume: T.Number, condition: T.Text, v0: T.Number, n: T.Number, out: T.Number,
  m0: T.Number, mEq: T.Number, pA: T.Number, pumpNa: T.Number, pumpK: T.Number, pumpAtp: T.Number, flow: FN,
};
const ALLELE_FIELDS: Readonly<Record<string, Ty>> = { p: T.Number, aa: T.Number, ab: T.Number, bb: T.Number };
const SARCOMERE_FIELDS: Readonly<Record<string, Ty>> = { length: T.Number, force: T.Number };

function lifeField(v: LifeValue, field: string): unknown {
  switch (field) {
    case 'species': return v.species;
    case 'r': return v.r;
    case 'volume': return v.volume;
    case 'condition': return v.condition;
    case 'v0': return v.v0;
    case 'n': return v.n;
    case 'out': return v.out;
    case 'm0': return v.m0;
    case 'mEq': return v.mEq;
    case 'pA': return v.pA;
    case 'pumpNa': return v.pumpNa;
    case 'pumpK': return v.pumpK;
    case 'pumpAtp': return v.pumpAtp;
    case 'flow': return v.flow;
    default: return undefined;
  }
}

function checkSpecies(c: FormCheck): Refusal | undefined {
  const a = c.args[0];
  if (a && !a.omitted && typeof a.literal === 'string' && !isSpecies(a.literal)) {
    return { kind: 'bad_argument', message: `Unknown cell "${a.literal}".`, hint: 'Use animal, plant, plant-guard, macrophage, bacterium or rbc.', param: 0, params: { command: 'Cell', why: 'the species is not one of the six presets' } };
  }
  return undefined;
}

function cellRule(call: RuleCall): unknown {
  const species = text(call.values[0]);
  if (!species || !isSpecies(species)) return call.fail('degenerate', 'the species is animal, plant, plant-guard, macrophage, bacterium or rbc');
  const r = call.values[1] === undefined ? 2 : num(call.values[1]);
  const osm = call.values[2] === undefined ? 300 : num(call.values[2]);
  const solute = call.values[3] === undefined ? undefined : num(call.values[3]);
  const x = call.values[4] === undefined ? 0 : num(call.values[4]);
  const y = call.values[5] === undefined ? 0 : num(call.values[5]);
  const atp = call.values[6] === undefined ? 1 : num(call.values[6]);
  if (r === undefined || osm === undefined || x === undefined || y === undefined || atp === undefined) return call.fail('input_undefined', 'a cell number is undefined');
  if (call.values[3] !== undefined && solute === undefined) return call.fail('input_undefined', 'the solute is undefined');
  const made = makeCell({ species, osmolarity: osm, ...(solute !== undefined ? { solute } : {}), r, x, y, atp });
  if (typeof made === 'string') return call.fail(made === 'solute is the guard-cell slider' || made.startsWith('the guard') ? 'out_of_domain' : 'degenerate', made);
  return made;
}

function checkSample(c: FormCheck): Refusal | undefined {
  const a = c.args[2];
  const n = a && !a.omitted && typeof a.literal === 'number' ? a.literal : undefined;
  if (n !== undefined && n > MAX_TITRATION) {
    return { kind: 'limit', message: `A titration sample can have at most ${MAX_TITRATION} points.`, hint: '200 points already trace the curve.', param: 2, params: { max: MAX_TITRATION, what: 'points in a titration sample' }, limit: { name: 'titration sample', max: MAX_TITRATION, got: n } };
  }
  if (n !== undefined && !(n >= 2)) return { kind: 'bad_argument', message: 'A titration sample needs at least 2 points.', hint: 'Try 5.', param: 2, params: { command: 'Titration', why: 'the sample needs at least 2 points' } };
  return undefined;
}

function checkSarcomere(c: FormCheck): Refusal | undefined {
  const a = c.args[0];
  const n = a && !a.omitted && typeof a.literal === 'number' ? a.literal : undefined;
  if (n !== undefined && (n < PLATEAU_LO || n >= DESCEND_HI)) {
    return { kind: 'bad_argument', message: 'The force slope is not set on this part of the sarcomere.', hint: 'From 2.05 to 2.2 the force is full. Above 2.2 it falls, until 3.65.', param: 0, params: { command: 'Sarcomere', why: 'the length is off the part where the force is set' } };
  }
  return undefined;
}

function sampleRule(call: RuleCall): unknown {
  const water = call.values[0];
  const kind = text(call.values[1]);
  const n = num(call.values[2]);
  if (!isWaterValue(water)) return call.fail('input_undefined', 'the water is undefined');
  if (kind !== 'titration') return call.fail('degenerate', 'the sample is "titration"');
  if (n === undefined) return call.fail('input_undefined', 'the number of points is undefined');
  const count = Math.round(n);
  if (count > MAX_TITRATION) return call.fail('limit', `a titration sample is at most ${MAX_TITRATION} points`);
  const points = titrationPoints(water as WaterValue & AcidInput, count);
  if (!points) return call.fail(count < 2 ? 'degenerate' : 'input_undefined', count < 2 ? 'a titration sample needs at least 2 points' : 'the water has no acid concentration');
  return points;
}

function alleleRule(call: RuleCall): unknown {
  const p = num(call.values[0]);
  if (p === undefined) return call.fail('input_undefined', 'p is undefined');
  const made = hardyWeinberg(p);
  if (!made) return call.fail('out_of_domain', 'p is between 0 and 1');
  call.notify('hw_condition', { p });
  return made;
}

function growRule(call: RuleCall): unknown {
  const n0 = num(call.values[0]);
  const r = num(call.values[1]);
  const k = num(call.values[2]);
  if (n0 === undefined || r === undefined || k === undefined) return call.fail('input_undefined', 'a growth number is undefined');
  const made = logistic(n0, r, k);
  if (!made) return call.fail('degenerate', 'the start and the ceiling must be above 0');
  return made;
}

function sarcomereRule(call: RuleCall): unknown {
  const length = num(call.values[0]);
  if (length === undefined) return call.fail('input_undefined', 'the length is undefined');
  const made = sarcomere(length);
  if (!made) return call.fail('out_of_domain', 'the force slope is not set on this part of the sarcomere');
  return made;
}

function punnettRule(call: RuleCall): unknown {
  const mother = text(call.values[0]);
  const father = text(call.values[1]);
  if (mother === undefined || father === undefined) return call.fail('input_undefined', 'a genotype is undefined');
  const made = punnett(mother, father);
  if (made === 'limit') return call.fail('limit', 'a cross has at most 4 loci');
  if (made === 'bad') return call.fail('degenerate', 'a genotype is pairs of letters, and the two parents match');
  return made;
}

const fmt = (x: number): string => (Number.isFinite(x) ? String(Number(x.toFixed(3))) : 'undefined');

export const LIFE_COMMANDS: readonly CommandSpec[] = [
  {
    name: 'Cell',
    kind: 'object',
    group: 'physics',
    forms: [{
      params: [P('species', 'Text'), named('r', 'Number'), named('osmolarity', 'Number'), named('solute', 'Number'), named('x', 'Number'), named('y', 'Number'), named('atp', 'Number')],
      returns: 'Life',
      summary: 'one cell: a preset picture, and volume and membrane rates for the solver',
      explain: '{name} is a {0} cell',
      check: checkSpecies,
      rule: () => ({ run: cellRule }),
    }],
  },
  {
    name: 'Titration',
    kind: 'object',
    group: 'physics',
    forms: [{
      params: [P('water', 'Water'), P('kind', 'Text'), P('n', 'Number')],
      returns: 'List<Number>',
      summary: 'pH along a titration, at most 200 points',
      explain: '{name} samples {0}',
      check: checkSample,
      rule: () => ({ run: sampleRule }),
    }],
  },
  {
    name: 'Allele',
    kind: 'object',
    group: 'physics',
    forms: [{
      params: [P('p', 'Number')],
      returns: 'Allele',
      summary: 'Hardy–Weinberg genotypes p², 2pq and q²',
      explain: '{name} is the genotypes at p = {0}',
      rule: () => ({ run: alleleRule }),
    }],
  },
  {
    name: 'Grow',
    kind: 'object',
    group: 'physics',
    forms: [{
      params: [P('n0', 'Number'), P('r', 'Number'), P('k', 'Number')],
      returns: 'Function<Number>(1)',
      summary: 'logistic growth N(t) = K / (1 + (K/N0 − 1) e^(−rt)), the closed form',
      explain: '{name} grows from {0} toward {2}',
      rule: () => ({ run: growRule }),
    }],
  },
  {
    name: 'Sarcomere',
    kind: 'object',
    group: 'physics',
    forms: [{
      params: [P('length', 'Number')],
      returns: 'Sarcomere',
      summary: 'sarcomere force: T0 from 2.05 to 2.2 μm, then a straight fall',
      explain: '{name} is a sarcomere of length {0}',
      check: checkSarcomere,
      rule: () => ({ run: sarcomereRule }),
    }],
  },
  {
    name: 'Punnett',
    kind: 'object',
    group: 'physics',
    forms: [{
      params: [P('mother', 'Text'), P('father', 'Text')],
      returns: 'List<Number>',
      summary: 'one probability per cell of a cross of at most 4 loci',
      explain: '{name} is the cross of {0} and {1}',
      rule: () => ({ run: punnettRule }),
    }],
  },
];

const isLife = (v: unknown): v is LifeValue => typeof v === 'object' && v !== null && (v as { schema?: unknown }).schema === 'Life';
const isAllele = (v: unknown): v is AlleleValue => typeof v === 'object' && v !== null && (v as { schema?: unknown }).schema === 'Allele';
const isGrow = (v: unknown): v is GrowValue => typeof v === 'object' && v !== null && (v as { schema?: unknown }).schema === 'Grow';
const isSarcomere = (v: unknown): v is SarcomereValue => typeof v === 'object' && v !== null && (v as { schema?: unknown }).schema === 'Sarcomere';

/** Field readers, the algebra text and the Hardy–Weinberg notice. Commands are registered by `registerPhysics`. */
export function registerLife(): void {
  registerFieldNames('Life', () => Object.keys(LIFE_FIELDS));
  registerFieldTyper('Life', (field) => LIFE_FIELDS[field]);
  registerFieldReader('Life', (field, v) => (isLife(v) ? lifeField(v, field) : undefined));
  registerFieldNames('Allele', () => Object.keys(ALLELE_FIELDS));
  registerFieldTyper('Allele', (field) => ALLELE_FIELDS[field]);
  registerFieldReader('Allele', (field, v) => (isAllele(v) && (field === 'p' || field === 'aa' || field === 'ab' || field === 'bb') ? v[field] : undefined));
  registerFieldNames('Sarcomere', () => Object.keys(SARCOMERE_FIELDS));
  registerFieldTyper('Sarcomere', (field) => SARCOMERE_FIELDS[field]);
  registerFieldReader('Sarcomere', (field, v) => (isSarcomere(v) && (field === 'length' || field === 'force') ? v[field] : undefined));
  registerValueText((v) => {
    if (isLife(v)) return `${v.species} cell, ${v.condition}, volume ${fmt(v.volume)}`;
    if (isAllele(v)) return `genotypes ${fmt(v.aa)}, ${fmt(v.ab)}, ${fmt(v.bb)}`;
    if (isGrow(v)) return `logistic from ${fmt(v.n0)} toward ${fmt(v.k)}`;
    if (isSarcomere(v)) return `sarcomere ${fmt(v.length)} μm, force ${fmt(v.force)}`;
    return undefined;
  });
  registerNotice('hw_condition', { code: 'L101', severity: 'info', template: 'p stays {p}; this line has no selection, migration or drift.' });
}
