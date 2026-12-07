# Chemistry: implementation plan

Companion to `design.md`, `errors.md`, `agent.md` and `ui.md`. Every wave ships with deterministic unit tests and millisecond benchmarks before the next wave begins.

## Wave 1 — Core SoA mixture, ODE/BDF2/SSA solvers and Node benches
- **Files:**
  - `packages/kernel/src/chemistry/types.ts` — `Molecule`, `Mixture`, `Reaction`, `Enzyme`, `Strand`, `Ribosome` values and `AreaTypeNames` registration.
  - `packages/kernel/src/chemistry/kinetics.ts` — stoichiometry parser (`2 H2 + O2 -> 2 H2O`), RK4, damped-Newton BDF2 stiff solver, and seeded Gillespie SSA (`FlipArrays`, 0 B/step).
  - `packages/kernel/src/chemistry/mixture.ts` — SoA `Float64Array` particle pool (up to 6,000 molecules) + $O(N)$ counting-sort spatial hash + reactive collision step.
  - `packages/kernel/bench/chemistry.bench.ts` — cold generation, 6,000-molecule step, 6,000-event SSA, stiff Robertson BDF2, and `--expose-gc` 0-garbage rows.
- **Exit gate:** 6,000-molecule cold generate < 2.5 ms; step < 1.2 ms Node; 0 GC runs over 2,000 steps; exact integer atom conservation and Michaelis–Menten < 0.5% error.

## Wave 2 — Rust/WASM `+simd128` hot loops & SMILES / SBML parsers
- **Files:**
  - `packages/kernel/wasm/src/lib.rs` — add `chem_spatial_hash_step` and `chem_ssa_step` (zero crates, bit-exact `f64` parity with TS).
  - `packages/kernel/src/chemistry/smiles.ts` — hand-written recursive-descent SMILES parser (~200 lines TS) + 2D/3D layout.
  - `packages/kernel/src/chemistry/sbml.ts` — minimal XML-subset SBML Level 3 importer (~250 lines TS).
- **Exit gate:** `node packages/kernel/wasm/build.mjs --check` passes; TS vs WASM world hash identical every second for 60 s; 6,000-molecule Chrome 4× frame < 4.8 ms.

## Wave 3 — Enzymes/proteins (`.bcif`), RNA strands & WebGL 2 painters
- **Files:**
  - `packages/kernel/src/chemistry/bcif.ts` — hand-written MessagePack + BinaryCIF decoder (~250 lines TS) + curated offline fallback pockets.
  - `packages/kernel/src/chemistry/strand.ts` — DNA/RNA sequence validator, dot-bracket hairpin folder (~80 lines TS), and `Ribosome` codon translation state machine.
  - `packages/view/src/chemistry/painter.ts` — single-draw-call instanced molecule painter, Hermite ribbon protein painter, and base-rung strand painter in raw WebGL 2.
- **Exit gate:** 5,000-residue `.bcif` decode + mesh < 8 ms; 6,000 molecules draw in 1 WebGL 2 draw call (< 1.5 ms); cutaway plane works at 60 fps.

## Wave 4 — AI teacher chunks, UI tools & Chrome 4× CI gates
- **Files:**
  - `packages/teacher/src/catalogue/chemistry.ts` — `chem-basic`, `chem-kinetics`, `chem-macromolecules` chunks + `draw`/`figure` formatters.
  - `packages/ui/src/chemistry/` — tool strip actions, algebra live readouts, accessible announcements and performance bar row.
  - `packages/kernel/bench/chrome-life-science.mjs` — automated Chrome 4× CPU throttle bench suite enforcing every row of `design.md` 11.2.
- **Exit gate:** All chemistry rows pass in Node and Chrome 4×; CI fails on > 10% regression.
