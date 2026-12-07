# Chemistry: design

Status: proposed, for review by the product owner. Covers small molecules, reactive gas/liquid mixtures, chemical kinetics (ODE, stiff BDF2 and Gillespie SSA), enzymes and proteins (procedural catalytic pockets and BinaryCIF `.bcif` ribbons), and nucleic acid strands (DNA/RNA folding and ribosome translation), in 2D and 3D.

The engine is our own zero-dependency TypeScript code with optional zero-crate Rust/WASM hot loops (`packages/kernel/wasm/src/lib.rs`), following `docs/design/libraries.md` and `docs/design/performance.md`.

## 1. What the learner and the teacher get

### For the learner
- Build any small molecule from SMILES (`Molecule("CCO")`) and rotate it in 2D or 3D with ball-and-stick or space-filling CPK view.
- Fill a box with **up to 6,000 reacting molecules** and watch collision-driven reactions, equilibrium, Le Chatelier shifts and temperature effects at 60 fps.
- Run exact **Gillespie SSA** stochastic kinetics or **stiff BDF2 / RK4** reaction networks (`React(...)`) synced with live concentration curves.
- Inspect **enzymes and proteins** as procedural catalytic pockets or real PDB `.bcif` cartoon ribbons, change substrate or competitive-inhibitor sliders, and watch Michaelis–Menten saturation in real time.
- Watch **RNA and DNA** strands fold (`(((...)))`) and watch a **ribosome** translate an mRNA sequence codon-by-codon into a growing polypeptide chain.
- Pause, seek and replay deterministically across Chrome, Firefox and Safari.

### For the teacher (the live AI voice)
- "Show enzyme competitive inhibition" or "translate an mRNA strand" is 2 to 4 short lines.
- Every mixture, reaction, enzyme, strand and ribosome exposes readable values (`mix.count("H2O")`, `kin.rate`, `rib.codon`, `rib.peptideLength`) in `figure`.
- Errors name the exact token, stoichiometry or limit to fix (`errors.md`).

### Out of scope here
- All-atom quantum chemistry (DFT/Hartree-Fock) or nanosecond molecular dynamics force-field folding of full proteins. Protein dynamics use coarse-grained elastic modes, conformational morphing or kinetic binding coupled to structural states, and the approximation is always surfaced.

## 2. Syntax and commands (command group `chemistry`)

### 2.1 Object types

| Type | What it is | Value (plain data) |
|---|---|---|
| `Molecule` | Atom + bond graph (2D or 3D) | `atoms` (SoA typed arrays), `bonds`, `formula`, `mass` |
| `Mixture` | Bounded box of reacting particles | SoA `x, y, z, vx, vy, vz, species` (`FlipArrays`), `temp`, `count(name)`, `conc(name)` |
| `Reaction` | Coupled ODE / BDF2 / Gillespie SSA law | Species counts/concentrations, `rate`, `extent`, `equilibrium` |
| `Enzyme` | Procedural catalytic pocket or `.bcif` ribbon | `backbone`, `secondaryStructure`, `boundFraction`, `vmax`, `km` |
| `Strand` | DNA or RNA polymer with base sequence | `sequence`, `kind` (`"dsDNA"` \| `"ssRNA"` \| `"mRNA"`), `fold` (dot-bracket), `length` |
| `Ribosome` | Translation machine bound to an `mRNA` `Strand` | `codon`, `aminoAcid`, `peptideLength`, `stalled` |
| `Lab` | Reserved object `lab` (optional global settings) | `temp` (K), `ph` (0..14), `seed`, `mode` (`"ode"` \| `"bdf"` \| `"ssa"`) |

### 2.2 Commands

```text
# Molecules and reactive mixtures (up to 6,000 molecules)
mol = Molecule("CCO")                                      # SMILES -> 2D/3D graph
mix = Mixture(Box((0, 0), 10, 10), { H2: 3000, O2: 1500, H2O: 0 }, temp = 300)
r1  = React(2 H2 + O2 -> 2 H2O, k = 0.04, mode = "ssa")    # "ode" | "bdf" | "ssa" | "spatial"

# Enzymes and proteins
enz = Enzyme("6PXV", style = "ribbon")                     # curated PDB .bcif, offline fallback preset
enz = Enzyme(pocket = 1, sites = 2, km = 0.5, vmax = 2.0)  # procedural catalytic pocket
kin = React(E + S <-> ES -> E + P, k1 = 1.2, kr = 0.3, kcat = 0.8)

# RNA / DNA strands and ribosome translation
dna = Strand("ATGGCTTGCAAGTTCGGATAA", kind = "dsDNA")
rna = Strand("AUGGCUUGCAAGUUCGGAUAA", kind = "mRNA", fold = "...(((...)))...")
rib = Ribosome(rna, gtp = 1.0)
```

Read-only properties: `mix.count(s)`, `mix.conc(s)`, `mix.energy`, `mix.pressure`, `r1.rate`, `enz.bound`, `rib.codon`, `rib.peptideLength`, `dna.gc`.

## 3. Data layout (SoA + `FlipArrays`, zero GC per step)

Every collection uses flat Structure-of-Arrays typed buffers pre-allocated at creation time and swapped via `FlipArrays` (identical to `packages/kernel/src/physics/`):

- **Mixture (up to 6,000 molecules):** `x, y, z, vx, vy, vz` (`Float64Array(N)`), `species` (`Uint8Array(N)`), `radius` (`Float32Array(S)`), `color` (`Uint32Array(S)`).
- **Spatial hash:** flat `head: Int32Array(cellCount)` + `next: Int32Array(N)` rebuilt in $O(N)$ per step with zero heap objects.
- **Kinetics / SSA:** `counts: Float64Array(S)`, `stoich: Int8Array(R * S)`, `propensities: Float64Array(R)`.
- **Protein / RNA polymers:** packed `backbone: Float32Array(3 * M)`, `normals: Float32Array(3 * M)`, `ss: Uint8Array(M)` (`0 = coil`, `1 = helix`, `2 = sheet`), `baseCode: Uint8Array(M)`.

## 4. Solvers and numerical methods

1. **RK4 (`mode = "ode"`):** 4th-order Runge–Kutta for smooth mass-action, Michaelis–Menten and Hill kinetics.
2. **Stiff BDF2 / Implicit Midpoint (`mode = "bdf"`):** Damped Newton step with finite-difference Jacobian for fast/slow enzyme cascades and acid–base equilibria where explicit Euler blows up.
3. **Seeded Gillespie SSA (`mode = "ssa"`):** Exact stochastic reaction leaps using our deterministic xoshiro256\*\* PRNG; supports up to 6,000 reaction events per frame with exact integer mass conservation.
4. **Spatial reactive collisions (`mode = "spatial"`):** Overdamped/ballistic Brownian motion + $O(N)$ spatial-hash pair checks with Arrhenius activation probability $\exp(-E_a / RT)$ so learners see temperature and concentration change reaction rate directly.
5. **Hand-written minimal parsers (zero deps):**
   - SMILES recursive-descent parser (~200 lines TS) + spring-embedded 2D/3D layout.
   - BinaryCIF (`.bcif`) MessagePack + delta/run-length decoder (~250 lines TS) for curated PDB protein ribbons.
   - Dot-bracket RNA secondary-structure folder (~80 lines TS).
   - Minimal SBML Level 3 XML-subset importer (~250 lines TS).

## 5. Exact replay, checkpoints and seeking

- Fixed step grid aligned to `1/120 s` (or exact SSA event time capped at `t + dt`).
- Same seeded PRNG + IEEE-754 `f64` operation order across TypeScript and Rust/WASM guarantees identical world hashes on Chrome, Firefox and Safari.
- Checkpoints store raw typed-array snapshots capped at **32 MB** per figure; warm seeking in a 60 s film restores the nearest checkpoint and steps forward.

## 11. Speed, budgets and millisecond benchmarks

### 11.1 One level for every computer
Every budget is checked twice:
1. **Node bench** (`packages/kernel/bench/chemistry.bench.ts`, `--expose-gc`): target is **1/4 of the Chrome 4× budget** plus **0 bytes/step GC** after warm-up.
2. **Chrome bench** (`packages/kernel/bench/chrome-life-science.mjs`, DevTools CPU **4× slower**): target is the full budget below.

### 11.2 Millisecond budgets (5,000–6,000+ entities)

| Scene | Count | Cold generate (Node) | Frame step (Node) | Frame step (Chrome 4×) | Draw (WebGL 2) | GC / step |
|---|---|---|---|---|---|---|
| Apply one chemistry line | 1 | < 0.2 ms | < 0.2 ms | < 0.8 ms | — | 0 B |
| Reactive mixture (spatial collisions) | **6,000 molecules** | **< 2.5 ms** | **< 1.2 ms** | **< 4.8 ms** (worker) | **< 1.5 ms (1 draw call)** | **0 B** |
| Gillespie SSA network (20 reactions) | **6,000 events / frame** | < 0.5 ms | **< 0.6 ms** | **< 2.4 ms** | — | **0 B** |
| Stiff enzyme cascade (BDF2) | 50 species, 100 rxns | < 0.5 ms | **< 0.4 ms** | **< 1.6 ms** | — | **0 B** |
| Protein `.bcif` decode + ribbon mesh | **5,000 residues** | **< 8.0 ms** | **< 0.5 ms** (morph) | **< 2.0 ms** | **< 2.0 ms (1 draw call)** | **0 B** |
| RNA strand + ribosome + tRNA/GTP | 1,200 nt + 600 agents | **< 1.5 ms** | **< 0.5 ms** | **< 2.0 ms** | **< 1.2 ms** | **0 B** |
| Seek anywhere in 60 s film (warm) | 6,000 molecules | — | **< 25 ms** | **< 100 ms** | — | 0 B |

### 11.3 Hard limits per figure

| Item | Limit per figure | Over limit |
|---|---|---|
| Molecules in `Mixture` | **6,000** | Line refused with `M013` (`limit`) |
| Chemical species in a `Reaction` network | 128 | `M013` |
| Reactions in a figure | 256 | `M013` |
| SSA events per frame | 6,000 (auto-switches to tau-leaping notice `ssa_tau_leap` above) | notice |
| Protein residues per `Enzyme` | 10,000 | `M013` |
| Nucleotides per `Strand` | 5,000 | `M013` |
| Checkpoints | 32 MB | oldest dropped |

### 11.4 What the benches check (CI fails on > 10% regression)

| Check | What it measures | Pass |
|---|---|---|
| Cold generation 6,000 | Create `Mixture` of 6,000 molecules with spatial hash | < 2.5 ms Node |
| Worst frame 6,000 | Slowest frame of a 60 s reactive mixture film | within 11.2 |
| SSA mass conservation | `2 H2 + O2 -> 2 H2O` over 100,000 events | exact integer atom balance (0 drift) |
| Michaelis–Menten accuracy | Initial velocity $v_0$ vs $V_{\max}[S]/(K_m + [S])$ across 10 $[S]$ values | within 0.5% |
| Stiff BDF2 stability | Robertson stiff benchmark ($k_1=0.04, k_2=3\times10^7, k_3=10^4$) | finite, non-negative, within 1% |
| Bit-exact determinism | Same film twice, TS vs Rust/WASM, and Chrome/Firefox/Safari | identical world hash every second |
| Zero garbage | 2,000 steps of 6,000 molecules under `--expose-gc` | 0 GC runs, 0 bytes/step |
| Worker copy cost | Transferring 6,000 molecule instance buffer to page | < 0.5 ms |

### 11.5 When a solver moves to Rust (`packages/kernel/wasm/src/lib.rs`)
Follows `docs/features/physics/design.md` 11.6 verbatim:
- Any hot loop over 25% of its Chrome 4× goal moves into zero-crate Rust compiled to WASM (dual scalar + `+simd128` builds, SHA-256 checked via `node packages/kernel/wasm/build.mjs --check`).
- Priority candidates: (1) 6,000-molecule spatial-hash reactive collision pass, (2) tau-leap / Gillespie SSA inner loop, (3) 5,000-residue ribbon spline extrusion.
- TypeScript remains the reference implementation; a CI test asserts bit-exact world hashes between TS and WASM.

## 12. Drawing (`packages/view`)
- **Molecules & mixtures:** One instanced WebGL 2 draw call (`drawArraysInstanced`) for all 6,000 spheres/capsules using a packed `Float32Array` buffer (`x, y, z, r, rgba`).
- **Bonds & strands:** Tapered `TubeGraph` / ribbon instanced cylinders and spline strips with colour-coded A/U/G/C/T base rungs.
- **Proteins:** Smooth Hermite ribbon extrusion for helices/sheets/coils in 1 batched mesh draw call, with interactive cutaway clipping plane.
- **Inline / no-GPU fallback:** Static preview picture saved after 8 s off-screen (`docs/design/performance.md` 4).

## 13. Where each part lives

| Part | Package |
|---|---|
| SoA mixture, SMILES, ODE/BDF2/SSA solvers, `.bcif`/RNA parsers | `packages/kernel/src/chemistry/` |
| Zero-crate Rust/WASM hot loops | `packages/kernel/wasm/src/lib.rs` |
| Benches (`chemistry.bench.ts`, `chrome-life-science.mjs`) | `packages/kernel/bench/` |
| Instanced molecule, ribbon and strand painters | `packages/view/src/chemistry/` |
| Tool strip, algebra readouts, performance row | `packages/ui/` |
| AI catalogue chunks and lesson snippets | `packages/teacher/` |

## 14. Sources studied
See `docs/research/life-science-papers.md` sections 2, 3 and 7.
