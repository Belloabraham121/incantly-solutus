# Biology: implementation plan

Companion to `design.md`, `errors.md`, `agent.md` and `ui.md`. Every wave ships with deterministic accuracy tests, `--expose-gc` 0-garbage checks and millisecond benchmarks before the next wave begins.

## Wave 1 — Cross-species `Cell` grammar, 6,000-cell spheroid & Node benches
- **Files:**
  - `packages/kernel/src/biology/types.ts` — `Cell`, `Tissue`, `Vessel`, `Blood`, `Hormone`, `Organ`, `Neuron`, `Brain` values and `AreaTypeNames` registration.
  - `packages/kernel/src/biology/cell.ts` — cross-species procedural `cellPACK` organelle packer (`animal`, `plant-guard`, `macrophage`, `bacterium`, `rbc`) + osmotic ODE.
  - `packages/kernel/src/biology/spheroid.ts` — 6,000-cell SoA spatial-hash overdamped mechanics + 32³ oxygen diffusion PDE (`FlipArrays`, 0 B/step).
  - `packages/kernel/bench/biology.bench.ts` — cold generation and step benches for 6,000 cells + `--expose-gc` 0-garbage checks.
- **Exit gate:** 6,000-cell cold generate < 4.0 ms; step < 1.8 ms Node; 0 GC runs over 2,000 steps; van 't Hoff osmotic equilibrium within 1%.

## Wave 2 — Voronoi/Vertex epithelium, Human Skin & Rust/WASM `+simd128` hot loops
- **Files:**
  - `packages/kernel/src/biology/voronoi.ts` — hand-written Bowyer–Watson 2D Delaunay/Voronoi + Vertex energy solver (~180 lines TS) for 5,000-cell sheets.
  - `packages/kernel/src/biology/skin.ts` — stratified human skin builder (4 layers, papillary capillaries, sweat gland, hair follicle, melanocytes) + UV melanin PDE + vasodilation ODE.
  - `packages/kernel/wasm/src/lib.rs` — add `bio_spheroid_step`, `bio_pde_step` and `bio_vertex_step` (zero crates, dual scalar + `+simd128`, bit-exact `f64` parity).
- **Exit gate:** 5,000-cell epithelium cold generate < 5.0 ms, step < 1.5 ms Node; human skin step < 0.9 ms Node; `node packages/kernel/wasm/build.mjs --check` passes with identical TS/WASM world hashes.

## Wave 3 — Blood vessels (`Vessel`), 6,000 RBCs (`Blood`) & endocrine loops (`Hormone`)
- **Files:**
  - `packages/kernel/src/biology/vascular.ts` — 0D Windkessel + 1D arterial pulse-wave PDE on `TubeGraph` + 6,000-RBC parabolic Poiseuille advection (`FlipArrays`).
  - `packages/kernel/src/biology/hormone.ts` — multi-compartment Bergman insulin–glucose & Hill-kinetics endocrine loops coupled to `Vessel` transport.
  - `packages/kernel/wasm/src/lib.rs` — add `bio_blood_advect_step` and `bio_vessel_1d_step`.
- **Exit gate:** 6,000 RBCs cold generate < 2.5 ms, step < 1.0 ms Node; bifurcation flow conservation within 0.5%; 0 B/step GC.

## Wave 4 — Neuroscience (`Neuron`, `Brain`), Human Anatomy (`Organ`) & WebGL 2 painters
- **Files:**
  - `packages/kernel/src/biology/swc.ts` — hand-written SWC parser (~60 lines TS) + $O(C)$ Hines implicit tridiagonal Hodgkin–Huxley cable solver for 5,000 compartments.
  - `packages/kernel/src/biology/brain.ts` — TVB 68-region delay-coupled Wilson–Cowan / Jansen–Rit connectome solver.
  - `packages/view/src/biology/glb.ts` — hand-written minimal binary `.glb` mesh reader (~300 lines TS) + Uberon ontology table for HuBMAP HRA organs & cortical meshes.
  - `packages/view/src/biology/painter.ts` — raw WebGL 2 single-draw-call instanced cell/RBC painter, tapered `TubeGraph` painter, cutaway skin/cell shader, and GPU picking pass.
- **Exit gate:** 5,000-compartment neuron step < 0.8 ms Node; TVB 68-region brain step < 0.4 ms Node; Hodgkin–Huxley action potential within 2% of reference; 6,000 cells/RBCs draw in 1–2 WebGL 2 draw calls (< 2.0 ms).

## Wave 5 — AI teacher chunks, UI tools & Chrome 4× CI gates
- **Files:**
  - `packages/teacher/src/catalogue/biology.ts` — `bio-cells`, `bio-tissues`, `bio-vascular`, `bio-neuro` chunks + `draw`/`figure` formatters.
  - `packages/ui/src/biology/` — cutaway slider, organelle/organ click inspector, skin UV/temp & vessel plaque tools, algebra live readouts and performance row.
  - `packages/kernel/bench/chrome-life-science.mjs` — automated Chrome 4× CPU throttle bench suite enforcing every row of `design.md` 11.2.
- **Exit gate:** Every biology row passes in Node and Chrome 4×; CI fails on > 10% regression.
