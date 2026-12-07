# Life science and chemistry research: molecules, cells, tissues, vessels, organs and the brain on the web

Research notes gathered with Firecrawl (its research paper index and web search), checked against our v2 engine architecture in `docs/design/formula-language-and-kernel.md`, `docs/design/performance.md`, and `packages/kernel/wasm/src/lib.rs`. The papers are summarised in our own words; read the sources for the details.

## 1. The core split: formulas versus biological shape

In maths, physics and chemical kinetics, every state and motion is governed directly by equations. In cell biology, tissues, blood vessels, human anatomy and neuroscience, two layers must stay separate and couple through one deterministic state snapshot:

1. **The solver (dynamics):** ODEs (RK4 / stiff BDF2), stochastic reactions (Gillespie SSA), reaction-diffusion PDEs, overdamped cell mechanics, 0D/1D hemodynamics, cable equations, and delay-coupled neural-mass networks.
2. **The morphology (shape):** Procedural grammars (`Cell`, `Tissue`, `Strand`, `Vessel`) and curated open-licensed structural assets (`.bcif` proteins, `.swc` neurons, HuBMAP `.glb` organs), deformed and coloured by the solver's typed arrays rather than hand-coded per lesson.

## 2. Multiscale coupling and interoperable standards

| Paper | Source | What it gives us |
|---|---|---|
| Vivarium: an interface and engine for integrative multiscale modeling in computational biology (Agmon et al., 2022) | [DOI 10.1093/bioinformatics/btac049](https://doi.org/10.1093/bioinformatics/btac049) | Separates pure `Process` solvers from typed state stores and composite topologies, allowing heterogeneous models (metabolism + stochastic reactions + spatial cell mechanics) to step on one clock. |
| The dawn of interoperating spatial models in cell biology (Iwasa, Lyons & Johnson, 2022) | [DOI 10.1016/j.copbio.2022.102838](https://doi.org/10.1016/j.copbio.2022.102838) · [Simularium docs](https://simularium.allencell.org/tutorial) | Shows that a small set of spatial primitives (instanced agents, fibres/tubes, deformable surfaces) decouples biological visualisation from any single simulator. |
| SBML Level 3: an extensible format for the exchange and reuse of biological models (Keating et al., 2020) | [DOI 10.15252/msb.20199110](https://doi.org/10.15252/msb.20199110) | Standard representation for biochemical species, compartments, stoichiometry and kinetic laws; informs our `React` command and optional SBML import. |
| Reproducible computational biology experiments with SED-ML (Waltemath et al., 2011) | [DOI 10.1186/1752-0509-5-198](https://doi.org/10.1186/1752-0509-5-198) | Separates model definition from time-course experiment and solver choice, matching our deterministic script + clock replay model. |

## 3. Molecules, enzymes, proteins and RNA

| Paper | Source | What it gives us |
|---|---|---|
| Mol\* Viewer: modern web app for 3D visualization and analysis of large biomolecular structures (Sehnal et al., 2021) | [DOI 10.1093/nar/gkab314](https://doi.org/10.1093/nar/gkab314) | Proves that compressed BinaryCIF (`.bcif`) + GPU instanced geometry renders tens of thousands of residues at 60 fps in WebGL 2. |
| MolViewSpec: a Mol\* extension for describing and sharing molecular visualizations (Midlik et al., 2025) | [DOI 10.1093/nar/gkaf370](https://doi.org/10.1093/nar/gkaf370) · [MVS docs](https://molstar.org/mol-view-spec-docs/) | Decouples declarative molecular scene description (components, cartoons, ball-and-stick, labels, annotations) from the renderer; directly inspires our declarative `Enzyme` / `Molecule` / `Strand` styling. |
| Mesoscale Explorer: Visual Exploration of Large-Scale Molecular Models (Rose et al.) | [PMC11398308](https://pmc.ncbi.nlm.nih.gov/articles/PMC11398308/) | Demonstrates real-time WebGL exploration of huge cellular and viral macromolecular assemblies via instancing, level-of-detail spheres and cutaway planes. |

## 4. Cells, organelles and multicellular tissues

| Paper | Source | What it gives us |
|---|---|---|
| Comparing individual-based approaches to modelling the self-organization of multicellular tissues (Osborne et al., 2017) | [DOI 10.1371/journal.pcbi.1005387](https://doi.org/10.1371/journal.pcbi.1005387) | Benchmarks five cell-based paradigms in Chaste (cellular automata, Cellular Potts, overlapping spheres, Voronoi, Vertex model); guides our choice of off-lattice spheres for 6,000-cell spheroids and Voronoi/Vertex for confluent epithelia and skin. |
| PhysiCell: an Open Source Physics-Based Cell Simulator for 3-D Multicellular Systems (Ghaffarizadeh et al., 2018) | [DOI 10.1371/journal.pcbi.1005991](https://doi.org/10.1371/journal.pcbi.1005991) | Overdamped mechanics + cell-cycle phenotype state machine coupled to a 3D reaction-diffusion PDE grid for oxygen, glucose and cytokines. |
| cellPACK: a virtual mesoscope to model and visualize structural systems biology (Johnson et al., 2015) | [DOI 10.1038/nmeth.3204](https://doi.org/10.1038/nmeth.3204) | Rule-based procedural packing of organelles and macromolecules inside a cell volume; inspires our cross-species `Cell` grammar (animal, plant, bacterium, macrophage, RBC). |
| Vertex models capturing subcellular scales in epithelial tissues (Lange et al., 2025) | [DOI 10.1371/journal.pcbi.1012993](https://doi.org/10.1371/journal.pcbi.1012993) | Area/perimeter energy functional $E = \sum [K_A(A - A_0)^2 + K_P(P - P_0)^2]$ + T1 neighbour swaps for epithelial sheets and skin epidermis. |
| Tissue Forge: Interactive biological and biophysics simulation environment (Sego et al., 2022) | [DOI 10.1371/journal.pcbi.1010768](https://doi.org/10.1371/journal.pcbi.1010768) | Interactive particle-based biophysics with real-time parameter steering and spatial-hash neighbour potentials. |

## 5. Neuroscience and the brain

| Paper | Source | What it gives us |
|---|---|---|
| The NeuroML ecosystem for standardized multi-scale modeling in neuroscience (Sinha et al., 2024) | [DOI 10.7554/eLife.95135](https://doi.org/10.7554/eLife.95135) | Standard multi-compartment neuron, ion-channel and network specification; separates morphology from conductance kinetics. |
| neuTube 1.0 & standardized SWC neural morphologies (Feng et al., 2015; Mehta et al., 2023) | [DOI 10.1523/ENEURO.0049-14.2014](https://doi.org/10.1523/ENEURO.0049-14.2014) · [DOI 10.1038/s41467-023-42931-x](https://doi.org/10.1038/s41467-023-42931-x) | Minimal `(id, type, x, y, z, radius, parentId)` tree representation for single neurons; compiles in one pass into our `TubeGraph` primitive and Hines tridiagonal cable solver. |
| Geppetto: a reusable modular open platform for exploring neuroscience data and models (Cantarelli et al., 2018) | [DOI 10.1098/rstb.2017.0380](https://doi.org/10.1098/rstb.2017.0380) | Web-based neuroscience visualisation coupling live voltage traces to 3D compartmental morphology. |
| The Virtual Brain: a simulator of primate brain network dynamics (Sanz Leon et al., 2013) | [DOI 10.3389/fninf.2013.00010](https://doi.org/10.3389/fninf.2013.00010) | Whole-brain dynamics via 68–100 parcellated cortical regions coupled by structural connectome weights and propagation delays using neural-mass ODEs (Wilson-Cowan / Jansen-Rit), mapped onto cortical surface meshes. |

## 6. Human anatomy and blood vessel hemodynamics

| Paper | Source | What it gives us |
|---|---|---|
| HuBMAP 3D Human Reference Atlas (Börner et al., 2025; Herr et al., 2023) | [DOI 10.1038/s41592-024-02563-5](https://doi.org/10.1038/s41592-024-02563-5) · [DOI 10.1038/s41597-023-01993-8](https://doi.org/10.1038/s41597-023-01993-8) · [HRA docs](https://docs.humanatlas.io/) | 81 open-licensed 3D reference organs and 1,392 anatomical structures aligned in a Common Coordinate Framework with Uberon/ASCT+B ontology crosswalks. |
| The Open Anatomy Browser & BodyParts3D (Halle et al., 2017; Mitsuhashi et al., 2009) | [DOI 10.3389/fninf.2017.00022](https://doi.org/10.3389/fninf.2017.00022) | Zero-install web anatomy exploration with hierarchical part visibility, opacity, cutaway planes and semantic picking. |
| SimVascular & 0D/1D arterial hemodynamics (Updegrove et al., 2017; Reymond et al., 2009; Blanco et al., 2015; Mynard & Smolich, 2015) | [DOI 10.1007/s10439-016-1762-8](https://doi.org/10.1007/s10439-016-1762-8) · [DOI 10.1152/ajpheart.00037.2009](https://doi.org/10.1152/ajpheart.00037.2009) · [DOI 10.1109/TBME.2014.2364522](https://doi.org/10.1109/TBME.2014.2364522) · [DOI 10.1007/s10439-015-1313-8](https://doi.org/10.1007/s10439-015-1313-8) | Proves 0D Windkessel + 1D pulse-wave PDE on centerline-radius vessel trees reproduces physiological systolic/diastolic waves and laminar Poiseuille blood flow in milliseconds, avoiding hours-long 3D CFD. |

## 7. Performance architecture for 5,000–6,000+ entities in milliseconds

To generate and step 5,000–6,000+ molecules, cells, red blood cells or neuron compartments in **1 to 6 ms** with **zero third-party runtime libraries**:

1. **Structure-of-Arrays (SoA) Typed Arrays + `FlipArrays`:** All coordinates, velocities, radii, states, species IDs and scalar fields live in pre-allocated `Float64Array` / `Float32Array` / `Uint32Array` slabs swapped by index each step — **0 bytes of GC per step** after warm-up (same pattern as `packages/kernel/src/physics/`).
2. **$O(N)$ Counting-Sort Spatial Hash:** Fixed uniform grid (flat `Int32Array` cell head + next arrays, zero heap lists) resolves 6,000-cell adhesion/repulsion or 6,000-molecule reactive collisions in linear time.
3. **Zero-Crate Rust/WASM (`+simd128`) Hot Loops:** Following `docs/features/physics/design.md` 11.6 and `packages/kernel/wasm/src/lib.rs`, hot loops operate directly on linear WASM memory offsets with bit-exact `f64` parity against TypeScript fallbacks, verified by world-hash equality tests.
4. **Single-Draw-Call Instanced WebGL 2 / WebGPU:** 6,000 molecules, cells or RBCs upload one packed `Float32Array` instance buffer (`x, y, z, r, stateColor`) and render in **1 `drawArraysInstanced` call** (< 2 ms GPU time), with GPU-side cutaway clipping planes and smooth tapered `TubeGraph` sweeps for vessels and neurons.
