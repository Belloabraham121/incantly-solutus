/**
 * Acid, phase and titration on the water that already exists (docs/features/chemistry/solutions).
 * The liquid step and buoyancy keep reading level, region and density 1. They never read these.
 *
 * The weak-acid root is the one positive root of h³ + Ka h² − (Kw + Ka C) h − Ka Kw = 0, by a fixed
 * number of Newton steps from max(10⁻⁸, √(Ka C)). The same cubic in OH⁻ is the weak base. A strong
 * acid or base uses the exact limit x = ½(ca + √(ca² + 4)) with ca = C / √Kw.
 */
import { transition } from '../contracts/state-machine';
import type { MachineTable } from '../contracts/state-machine';

export const KW = 1e-14;
/** Acetic acid. The half-equivalence readout is −log10 of this. */
export const ACETIC_KA = 1.8e-5;
export const FREEZE_K = 273.15;
export const BOIL_K = 373.12;
export const MAX_TITRATION = 200;
const NEWTON_STEPS = 40;

export type Phase = 'solid' | 'liquid' | 'gas';
type PhaseEvent = 'melt' | 'freeze' | 'boil' | 'condense';

/** Ice below 273.15 K, liquid until 373.12 K, gas at and above 373.12 K. */
export const PHASE_MACHINE: MachineTable<Phase, PhaseEvent> = {
  solid: { melt: 'liquid' },
  liquid: { freeze: 'solid', boil: 'gas' },
  gas: { condense: 'liquid' },
};

/** What an acid readout reads off a water value. Absent fields are ordinary water. */
export interface AcidInput {
  readonly ka?: number;
  readonly kb?: number;
  readonly conc?: number;
  readonly salt?: number;
  readonly strong?: boolean;
  readonly temp?: number;
  readonly va?: number;
  readonly titrant?: number;
}

export interface PhRead {
  readonly ph: number;
  /** True when the shown pH is the Henderson–Hasselbalch shortcut and the salt is above 0.1. */
  readonly shortcut: boolean;
}

/** The phase of water at `temp` kelvin. An omitted temperature stays liquid. */
export function phaseName(temp: number | undefined): Phase {
  if (temp === undefined || !Number.isFinite(temp)) return 'liquid';
  if (temp < FREEZE_K) return transition(PHASE_MACHINE, 'liquid', 'freeze') ?? 'liquid';
  if (temp >= BOIL_K - 1e-9) return transition(PHASE_MACHINE, 'liquid', 'boil') ?? 'liquid';
  return 'liquid';
}

/** True at 273.15 K and within 0.1 K of 373.12 K. The label does not move the water. */
export function onPhaseBoundary(temp: number | undefined): boolean {
  if (temp === undefined || !Number.isFinite(temp)) return false;
  return Math.abs(temp - FREEZE_K) <= 1e-9 || Math.abs(temp - BOIL_K) <= 0.1;
}

/** The one positive root of the weak monoprotic cubic. `ka` is Ka or Kb. */
export function weakRoot(ka: number, conc: number): number {
  const a = ka;
  const b = -(KW + ka * conc);
  const d = -ka * KW;
  let h = Math.max(1e-8, Math.sqrt(Math.max(0, ka * conc)));
  for (let i = 0; i < NEWTON_STEPS; i++) {
    const f = ((h + a) * h + b) * h + d;
    const fp = (3 * h + 2 * a) * h + b;
    if (!(fp !== 0)) break;
    const next = h - f / fp;
    if (!(next > 0) || !Number.isFinite(next)) break;
    if (Math.abs(next - h) <= 1e-15 * Math.max(1, h)) return next;
    h = next;
  }
  return h;
}

/** [H⁺] of a strong acid, or [OH⁻] of a strong base, including the water term. */
export function strongIon(conc: number): number {
  const s = Math.sqrt(KW);
  const ca = conc / s;
  return 0.5 * (ca + Math.sqrt(ca * ca + 4)) * s;
}

export function strongAcidPh(conc: number): number {
  if (conc === 0) return 7;
  return -Math.log10(strongIon(conc));
}

export function strongBasePh(conc: number): number {
  if (conc === 0) return 7;
  return 14 + Math.log10(strongIon(conc));
}

export function weakAcidPh(ka: number, conc: number): number {
  if (conc === 0) return 7;
  return -Math.log10(weakRoot(ka, conc));
}

export function weakBasePh(kb: number, conc: number): number {
  if (conc === 0) return 7;
  return 14 + Math.log10(weakRoot(kb, conc));
}

/**
 * The pH a water value shows. A buffer shows pKa + log10(salt / conc). The shortcut notice is only
 * raised by the caller when `shortcut` is set, which is a buffer whose salt is above 0.1.
 */
export function phRead(a: AcidInput): PhRead | undefined {
  const conc = a.conc;
  const salt = a.salt;
  if (a.strong === true && a.kb !== undefined && a.kb > 0 && (a.ka === undefined || !(a.ka > 0))) {
    if (!(conc !== undefined && conc >= 0)) return undefined;
    return { ph: strongBasePh(conc), shortcut: false };
  }
  if (a.strong === true) {
    if (!(conc !== undefined && conc >= 0)) return undefined;
    return { ph: strongAcidPh(conc), shortcut: false };
  }
  if (a.ka !== undefined && a.ka > 0 && salt !== undefined && salt > 0 && conc !== undefined && conc > 0) {
    return { ph: -Math.log10(a.ka) + Math.log10(salt / conc), shortcut: salt > 0.1 };
  }
  if (a.ka !== undefined && a.ka > 0 && conc !== undefined && conc >= 0) return { ph: weakAcidPh(a.ka, conc), shortcut: false };
  if (a.kb !== undefined && a.kb > 0 && conc !== undefined && conc >= 0) return { ph: weakBasePh(a.kb, conc), shortcut: false };
  if (a.ka !== undefined && a.ka > 0 && salt !== undefined && salt > 0 && !(conc !== undefined && conc > 0)) {
    return { ph: weakBasePh(KW / a.ka, salt), shortcut: false };
  }
  return undefined;
}

/** pH of a titration point. `vb` is the volume of strong titrant already added. */
export function titrationPh(a: AcidInput, vb: number): number | undefined {
  const conc = a.conc;
  if (!(conc !== undefined && conc > 0) || !(vb >= 0)) return undefined;
  const va = a.va !== undefined && a.va > 0 ? a.va : 1;
  const titrant = a.titrant !== undefined && a.titrant > 0 ? a.titrant : 0.05;
  const na = conc * va;
  const nb = titrant * vb;
  const volume = va + vb;
  const eps = 1e-9 * Math.max(1, na);
  if (a.strong === true && !(a.kb !== undefined && a.kb > 0)) {
    const left = na - nb;
    if (left > eps) return strongAcidPh(left / volume);
    if (left < -eps) return strongBasePh(-left / volume);
    return 7;
  }
  const ka = a.ka;
  if (!(ka !== undefined && ka > 0)) return undefined;
  if (nb <= eps) return weakAcidPh(ka, na / volume);
  if (nb < na - eps) {
    const ha = (na - nb) / volume;
    const salt = nb / volume;
    return -Math.log10(ka) + Math.log10(salt / ha);
  }
  if (nb <= na + eps) return weakBasePh(KW / ka, na / volume);
  return strongBasePh((nb - na) / volume);
}

/** `n` pH values from no titrant to twice the equivalence volume. `n` is at most {@link MAX_TITRATION}. */
export function titrationPoints(a: AcidInput, n: number): number[] | undefined {
  if (!Number.isInteger(n) || n < 2 || n > MAX_TITRATION) return undefined;
  const conc = a.conc;
  if (!(conc !== undefined && conc > 0)) return undefined;
  const va = a.va !== undefined && a.va > 0 ? a.va : 1;
  const titrant = a.titrant !== undefined && a.titrant > 0 ? a.titrant : 0.05;
  const veq = (conc * va) / titrant;
  const out: number[] = [];
  for (let i = 0; i < n; i++) {
    const ph = titrationPh(a, (2 * veq * i) / (n - 1));
    if (ph === undefined || !Number.isFinite(ph)) return undefined;
    out.push(ph);
  }
  return out;
}
