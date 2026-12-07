# Biology: design

Status: proposed, for review by the product owner. Covers cross-species single cells (`Cell`), multicellular tissues and human skin (`Tissue`), blood vessels and flowing red blood cells (`Vessel`, `Blood`), endocrine hormone cascades (`Hormone`), human anatomy (`Organ`), and neuroscience (`Neuron`, `Brain`, `Spike`), in 2D and 3D.

The engine is our own zero-dependency TypeScript code with zero-crate Rust/WASM (`+simd128`) hot loops (`packages/kernel/wasm/src/lib.rs`) and our own WebGL 2 / WebGPU renderer (`packages/view`), following `docs/design/libraries.md` and `docs/design/performance.md`.

## 1. What the learner and the teacher get

### For the learner
- Generate **any cell across species** (`"animal"`, `"plant-guard"`, `"macrophage"`, `"bacterium"`, `"rbc"`) with procedural `cellPACK`-style organelles, interactive equatorial cutaway planes, and live osmotic volume / turgor dynamics.
- Generate and step **up to 6,000 interacting cells** in milliseconds (3D tumor/tissue spheroids with $O_2$/glucose diffusion PDEs, or **5,000-cell** Voronoi/Vertex epithelial sheets).
- Explore **human skin** (`Tissue("skin", ...)`) as a stratified cross-section (stratum corneum, epidermis keratinocytes + melanocytes, dermis papillary capillaries + sweat gland + hair follicle, hypodermis adipocytes) responding live to UV index and ambient temperature.
- Simulate **blood vessels and hormones**: pulsatile 0D Windkessel + 1D arterial wave propagation, **6,000 red blood cells** advected along parabolic Poiseuille laminar flow, and endocrine feedback loops (pancreas → bloodstream → muscle/liver receptor & GLUT4 translocation).
- Inspect **human anatomy organs** (curated open-licensed HuBMAP HRA quantized `.glb` meshes with Uberon ontology picking and sagittal/coronal/axial cutaways).
- Simulate **neuroscience across two scales**: single multi-compartment neurons (`SWC` → `TubeGraph`, **5,000 compartments**, Hines Hodgkin–Huxley action potential waves) and whole-brain dynamics (`The Virtual Brain` 68-region cortical mesh + white-matter tracts + neural-mass ODEs + live EEG/BOLD traces).

### For the teacher (the live AI voice)
- "Compare a plant cell and a macrophage in hypotonic water", "show UV melanin transfer in human skin", or "fire a CA1 pyramidal neuron" takes 2 to 4 short Solutus lines.
- Every biological object exposes readable live numbers (`cell.volume`, `skin.melanin`, `vessel.pressure`, `ins.glucose`, `n.voltage`, `br.activity`) in `figure`.

### Out of scope here
- Patient-specific clinical diagnosis or hours-long 3D Navier–Stokes CFD. Cardiovascular flow uses validated 0D/1D reduced-order hemodynamics; whole-brain dynamics use neural-mass mean-field ODEs; approximations are always surfaced cleanly.

## 2. Syntax and commands (command group `biology`)

### 2.1 Object types

| Type | What it is | Value (plain data) |
|---|---|---|
| `Cell` | Procedural cross-species single cell with cutaway & organelle pack | `species`, `volume`, `turgor`, `organelles` (SoA buffers), `cut` |
| `Tissue` | Multicellular spheroid (6,000 cells), Voronoi/Vertex sheet (5,000 cells) or stratified human skin | SoA `x, y, z, r, phase, pigment` (`FlipArrays`), `count`, coupled PDE `field` |
| `Vessel` | Centerline-radius arterial/venous `TubeGraph` + 0D/1D hemodynamic solver | `nodes`, `edges`, `area`, `pressure`, `flow`, `cutaway` |
| `Blood` | Instanced RBC/leukocyte particle stream inside a `Vessel` | SoA `edgeIdx, s, radialOffset, speed` (`FlipArrays`), `count` |
| `Hormone` | Endocrine gland → vessel → target cell signaling & feedback loop | `bloodLevel`, `receptorBound`, `effector`, `pathway` |
| `Organ` | Curated ontology-tagged 3D human anatomy mesh (HuBMAP HRA) | `uberonId`, `parts`, `cut`, `opacity` |
| `Neuron` | Multi-compartment SWC/NeuroML `TubeGraph` + Hines HH cable solver | `nodes`, `edges`, `voltage` (`Float64Array`), `firingRate` |
| `Brain` | Parcellated cortical mesh + white-matter tracts + TVB neural-mass ODEs | `regions` (`Float64Array`), `tracts`, `eeg` |
| `Bio` | Reserved object `bio` (optional global settings) | `temp` (°C), `seed`, `cut` (global clip plane) |

### 2.2 Commands

```text
# Cross-species single cell (procedural cellPACK organelle packing + cutaway)
osm = 300 in 100..600 step 10
c1  = Cell("plant-guard", r = 8, cut = true)             # "animal"|"plant-guard"|"macrophage"|"bacterium"|"rbc"
c1 with osmolarity = osm

# Multicellular tissues (up to 6,000 cells) and Human Skin
sph  = Tissue("spheroid", count = 6000, r = 40, o2 = 1)  # PhysiCell off-lattice + 32^3 O2 PDE
epi  = Tissue("epithelium", count = 5000, w = 100, h = 100)
skin = Tissue("skin", w = 400, h = 320, uv = uv, temp = temp)

# Blood vessels (0D/1D hemodynamics), 6,000 RBCs & endocrine hormones
v   = Vessel(path, r = 5, hr = 72, plaque = 0.0, cutaway = true)
rbc = Blood(v, count = 6000)
ins = Hormone(islet, v, muscle, feedback = "bergman", meal = meal, sensitivity = sens)

# Human anatomy & Neuroscience
heart = Organ("UBERON:0000948", cut = "coronal")
n     = Neuron("pyramidal-ca1")
Spike(n, current = 12)
br    = Brain("cortex-68", model = "wilson-cowan", coupling = 0.4)
```

Read-only properties: `c1.volume`, `c1.turgor`, `sph.count`, `sph.hypoxic`, `skin.melanin`, `skin.flow`, `v.pressure`, `v.flow`, `rbc.speed`, `ins.glucose`, `ins.insulin`, `n.voltage`, `n.spikes`, `br.activity`.

## 3. Data layout (SoA + `FlipArrays`, zero GC per step)

- **Multicellular spheroid (6,000 cells):** `x, y, z, vx, vy, vz, r, o2` (`Float64Array(N)`), `phase` (`Uint8Array(N)`), flat counting-sort spatial hash `head: Int32Array(cells)` + `next: Int32Array(N)`.
- **Epithelium / Skin (`poly-cells`):** hand-written Bowyer–Watson 2D Delaunay/Voronoi vertex buffer (`Float32Array`) + polygon index offsets (`Uint32Array`) + 64 × 32 melanin/morphogen PDE grid (`FlipArrays`).
- **Vessel & Blood (6,000 RBCs):** `TubeGraph` centerline nodes `Float32Array(4 * M)` (`x, y, z, r`) + `edges: Uint32Array(2 * E)` + 1D segment `area, flow, pressure` (`Float64Array(S)`) + RBC parametric coordinates `edgeIdx: Uint16Array(N)`, `s, radial: Float32Array(N)`.
- **Neuron (5,000 compartments) & Brain:** `TubeGraph` nodes/edges + Hines tridiagonal `V, m, h, n` (`Float64Array(C)`) + 68-region delay ring-buffer (`Float64Array(68 * maxDelay)`).

## 4. Solvers and numerical methods

1. **Spatial-hash overdamped cell mechanics + reaction-diffusion PDE (`Tissue("spheroid")`):** Linear-time neighbor adhesion/repulsion coupled to 3D explicit/Crank–Nicolson oxygen/nutrient grid with CFL check.
2. **Vertex / Voronoi epithelial mechanics (`Tissue("epithelium")`, `Tissue("skin")`):** Area/perimeter energy gradient + basal keratinocyte migration + UV melanin diffusion PDE + dermal capillary vasodilation ODE.
3. **0D Windkessel + 1D arterial pulse-wave PDE (`Vessel`, `Blood`):** Time-varying heart elastance + 1D mass/momentum conservation with elastic tube law $P(A) = P_0 + \beta(\sqrt{A} - \sqrt{A_0})$ + parabolic Poiseuille RBC advection $v(r) = v_{\max}(1 - (r/R)^2)$.
4. **Endocrine ODE feedback (`Hormone`):** Stiff BDF2 / RK4 Bergman insulin–glucose or Hill-kinetics hormonal loops coupled to vessel transport.
5. **Hines implicit tridiagonal cable solver (`Neuron`):** $O(C)$ tree Gaussian elimination for Hodgkin–Huxley / Morris–Lecar membrane voltage waves on SWC trees (5,000 compartments in < 0.8 ms).
6. **Whole-brain delay-coupled neural mass (`Brain`):** Wilson–Cowan / Jansen–Rit ODEs over a 68-region structural connectome with axonal conduction delays $\tau_{ij} = d_{ij} / v$.

## 5. Exact replay, checkpoints and seeking

Fixed solver step grid, deterministic seeded PRNG, IEEE-754 `f64` operation order across TS and Rust/WASM, and 32 MB checkpoint cap per figure for instant warm seeking in 60 s films.

## 11. Speed, budgets and millisecond benchmarks

### 11.1 One level for every computer
Every row is measured twice:
1. **Node bench** (`packages/kernel/bench/biology.bench.ts`, `--expose-gc`): target is **1/4 of the Chrome 4× budget** plus **0 bytes/step GC** after warm-up.
2. **Chrome bench** (`packages/kernel/bench/chrome-life-science.mjs`, DevTools CPU **4× slower**): target is the full budget below.

### 11.2 Millisecond budgets (5,000–6,000+ entities)

| Scene | Count | Cold generate (Node) | Frame step (Node) | Frame step (Chrome 4×) | Draw (WebGL 2) | GC / step |
|---|---|---|---|---|---|---|
| Apply one biology line | 1 | < 0.2 ms | < 0.2 ms | < 0.8 ms | — | 0 B |
| Multicellular spheroid + 32³ $O_2$ PDE | **6,000 cells** | **< 4.0 ms** | **< 1.8 ms** | **< 7.2 ms** (worker) | **< 2.0 ms (1 draw call)** | **0 B** |
| Epithelial Voronoi/Vertex sheet | **5,000 cells** | **< 5.0 ms** | **< 1.5 ms** | **< 6.0 ms** (worker) | **< 2.0 ms (1 draw call)** | **0 B** |
| Human skin UV + thermoregulation | 4 strata + 6 capillaries + 64×32 PDE + 500 RBCs | **< 3.5 ms** | **< 0.9 ms** | **< 3.6 ms** | **< 2.0 ms** | **0 B** |
| Blood vessel + laminar RBC flow | 256 segments + **6,000 RBCs** | **< 2.5 ms** | **< 1.0 ms** | **< 4.0 ms** | **< 1.5 ms (2 draw calls)** | **0 B** |
| Cross-species cutaway cell | 1 cell + 200 organelles + 2,000 ions | **< 2.0 ms** | **< 0.5 ms** | **< 2.0 ms** | **< 1.8 ms** | **0 B** |
| Endocrine hormone feedback loop | 4-ODE Bergman + 1,000 hormones/glucose | **< 1.5 ms** | **< 0.4 ms** | **< 1.6 ms** | **< 1.5 ms** | **0 B** |
| Single neuron (SWC + Hines HH cable) | **5,000 compartments** | **< 3.0 ms** | **< 0.8 ms** | **< 3.2 ms** | **< 1.8 ms (1 draw call)** | **0 B** |
| Whole brain (TVB 68-region connectome) | 68 nodes + 50k cortical tris + 2,000 tracts | **< 6.0 ms** | **< 0.4 ms** | **< 1.6 ms** | **< 2.5 ms** | **0 B** |
| Seek anywhere in 60 s bio film (warm) | 6,000 cells or RBCs | — | **< 25 ms** | **< 100 ms** | — | 0 B |

### 11.3 Hard limits per figure

| Item | Limit per figure | Over limit |
|---|---|---|
| Cells in `Tissue("spheroid")` | **6,000** | Line refused with `L013` (`limit`) |
| Cells in `Tissue("epithelium")` | **5,000** | `L013` |
| Red blood cells / hormones in `Blood` | **6,000** | `L013` |
| Vessel segments per `Vessel` | 1,024 | `L013` |
| Compartments per `Neuron` | **5,000** | `L013` |
| PDE grid in biology | 64 × 64 (2D) or 32 × 32 × 32 (3D) | `L013` |
| Anatomy mesh triangles (`Organ` / `Brain`) | 200,000 (shared 3D budget) | LOD decimation notice |
| Checkpoints | 32 MB | oldest dropped |

### 11.4 What the benches check (CI fails on > 10% regression)

| Check | What it measures | Pass |
|---|---|---|
| Cold generation 6,000 | Generate 6,000-cell spheroid, 5,000-cell epithelium, 6,000 RBCs, 5,000-compartment neuron | all within 11.2 (< 5 ms Node) |
| Worst frame 6,000 | Slowest frame of a 60 s film for spheroid, skin, blood vessel, neuron | within 11.2 |
| Hodgkin–Huxley accuracy | Action potential threshold, peak (+30 to +45 mV) and conduction velocity on unmyelinated/myelinated axon | within 2% of analytical/reference cable |
| Hemodynamic flow conservation | Total outflow across vessel bifurcation vs inflow; physiological systolic/diastolic pulse wave | within 0.5% flow conservation |
| Osmotic equilibrium | Plant vs animal cell volume at iso/hypo/hypertonic osmolarity | within 1% of van 't Hoff equilibrium |
| Bit-exact determinism | Same film twice, TS vs Rust/WASM, Chrome/Firefox/Safari | identical world hash every second |
| Zero garbage | 2,000 steps of 6,000 cells and 6,000 RBCs under `--expose-gc` | 0 GC runs, 0 bytes/step |
| Worker copy cost | Transferring 6,000-instance buffer to page | < 0.5 ms |

### 11.5 When a solver moves to Rust (`packages/kernel/wasm/src/lib.rs`)
Follows `docs/features/physics/design.md` 11.6 verbatim:
- Any hot loop over 25% of its Chrome 4× goal moves into zero-crate Rust compiled to WASM (dual scalar + `+simd128` builds, SHA-256 checked via `node packages/kernel/wasm/build.mjs --check`).
- Priority candidates: (1) 6,000-cell spatial-hash mechanics + 32³ $O_2$ PDE sweep, (2) 5,000-cell Vertex/Voronoi relaxation, (3) 6,000-RBC Poiseuille advection + 1D vessel pulse step, (4) 5,000-compartment Hines tridiagonal solve.
- TypeScript stays the reference implementation with bit-exact world-hash CI verification.

## 12. Drawing (`packages/view`)
- **Cells & RBCs (6,000):** 1 instanced WebGL 2 draw call (`drawArraysInstanced`) for spheres, ellipsoids or biconcave RBC discs; Fresnel translucent plasma membrane + GPU cutaway plane for single cells.
- **Vessels & neurons:** Smooth tapered `TubeGraph` sweeps with per-node voltage/pressure colour ramps and optional vessel lumen cutaway.
- **Epithelium & human skin:** Batched `PolyCellTessellation` + stratified tissue block with front cutaway face and animated capillary/melanin overlays.
- **Organs & brain:** Hand-written minimal binary `.glb` reader (~300 lines TS, pre-quantized vertex buffers, no Draco WASM) with per-part Uberon picking and sagittal/coronal/axial clip planes.

## 13. Where each part lives

| Part | Package |
|---|---|
| `Cell`, `Tissue`, `Vessel`, `Blood`, `Hormone`, `Organ`, `Neuron`, `Brain` solvers & parsers | `packages/kernel/src/biology/` |
| Zero-crate Rust/WASM hot loops | `packages/kernel/wasm/src/lib.rs` |
| Benches (`biology.bench.ts`, `chrome-life-science.mjs`) | `packages/kernel/bench/` |
| Instanced cell/RBC, `TubeGraph`, skin cutaway and `.glb` atlas painters | `packages/view/src/biology/` |
| Tool strip, cutaway slider, organelle/organ inspector, algebra rows | `packages/ui/` |
| AI catalogue chunks and lesson snippets | `packages/teacher/` |

## 14. Sources studied
See `docs/research/life-science-papers.md` sections 2, 4, 5, 6 and 7.
