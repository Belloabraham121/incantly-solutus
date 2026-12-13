/**
 * Closed forms (docs/features/biology/genetics, docs/features/biology/physiology).
 * Hardy–Weinberg and logistic growth are the formulas, not a fit. The sarcomere force is T0 on
 * 2.05–2.2 μm and a straight fall from there to 0 at 3.65 μm (a teaching slope; the measured
 * Gordon slope is not in the kernel). Below 2.05 μm the ascending slope is unset.
 * Punnett cells are probabilities. The chi-square sum is `ChiSquaredTest`, not a second sum.
 */

export interface AlleleValue {
  readonly schema: 'Allele';
  readonly p: number;
  readonly aa: number;
  readonly ab: number;
  readonly bb: number;
}

export interface GrowValue {
  readonly schema: 'Grow';
  readonly n0: number;
  readonly r: number;
  readonly k: number;
  readonly arity: 1;
  readonly ret: 'Number';
  call(t: number): number;
  call1(t: number): number;
}

export interface SarcomereValue {
  readonly schema: 'Sarcomere';
  readonly length: number;
  readonly force: number;
}

export const PLATEAU_LO = 2.05;
export const PLATEAU_HI = 2.2;
/** Where the teaching descending line reaches 0. */
export const DESCEND_HI = 3.65;

/** p², 2pq, q². `p` is unchanged: this line has no selection. */
export function hardyWeinberg(p: number): AlleleValue | undefined {
  if (!(p >= 0 && p <= 1) || !Number.isFinite(p)) return undefined;
  const q = 1 - p;
  return { schema: 'Allele', p, aa: p * p, ab: 2 * p * q, bb: q * q };
}

/** N(t) = K / (1 + (K/N0 − 1) e^{−rt}). */
export function logistic(n0: number, r: number, k: number): GrowValue | undefined {
  if (!(n0 > 0) || !(k > 0) || !Number.isFinite(r)) return undefined;
  const call1 = (t: number): number => {
    if (!Number.isFinite(t)) return Number.NaN;
    if (n0 === k || r === 0) return n0 === k ? k : k / (1 + (k / n0 - 1) * Math.exp(0));
    const growth = Math.exp(-r * t);
    if (!Number.isFinite(growth)) return r > 0 ? (t > 0 ? k : 0) : (t > 0 ? 0 : k);
    return k / (1 + (k / n0 - 1) * growth);
  };
  return { schema: 'Grow', n0, r, k, arity: 1, ret: 'Number', call: call1, call1 };
}

/** The closed form at `t`, for a check that does not go through the command. */
export function logisticAt(n0: number, r: number, k: number, t: number): number {
  return k / (1 + (k / n0 - 1) * Math.exp(-r * t));
}

/**
 * Force in units of T0. On the plateau it is 1. Above 2.2 μm it falls. Below 2.05 μm, or past
 * 3.65 μm, it is unset.
 */
export function sarcomereForce(length: number): number | undefined {
  if (!Number.isFinite(length)) return undefined;
  if (length >= PLATEAU_LO && length <= PLATEAU_HI) return 1;
  if (length > PLATEAU_HI && length < DESCEND_HI) return (DESCEND_HI - length) / (DESCEND_HI - PLATEAU_HI);
  return undefined;
}

export function sarcomere(length: number): SarcomereValue | undefined {
  const force = sarcomereForce(length);
  if (force === undefined) return undefined;
  return { schema: 'Sarcomere', length, force };
}

/**
 * One probability per cell of the square, at most 4 loci. Each parent gamete is equally likely
 * among the alleles it can make. The probabilities sum to 1. A string that is not pairs of letters,
 * or two genotypes of different length, is refused by the caller.
 */
export function punnett(mother: string, father: string): number[] | 'limit' | 'bad' {
  if (mother.length > 8 || father.length > 8) return 'limit';
  if (mother.length === 0 || mother.length !== father.length || mother.length % 2 !== 0) return 'bad';
  const gametes = (geno: string): { readonly p: number }[] | undefined => {
    const loci: { readonly p: number }[][] = [];
    for (let i = 0; i < geno.length; i += 2) {
      const x = geno.charAt(i);
      const y = geno.charAt(i + 1);
      if (!/[A-Za-z]/.test(x) || !/[A-Za-z]/.test(y)) return undefined;
      loci.push(x === y ? [{ p: 1 }] : [{ p: 0.5 }, { p: 0.5 }]);
    }
    let acc: { readonly p: number }[] = [{ p: 1 }];
    for (const locus of loci) {
      const next: { p: number }[] = [];
      for (const g of acc) for (const allele of locus) next.push({ p: g.p * allele.p });
      acc = next;
    }
    return acc;
  };
  const left = gametes(mother);
  const right = gametes(father);
  if (!left || !right) return 'bad';
  const out: number[] = [];
  for (const m of left) for (const f of right) out.push(m.p * f.p);
  return out;
}
