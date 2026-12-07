# Biology: what the learner sees and does

Companion to `design.md`. Consistent across the studio, `createApp` embeds and inline Tiptap figures.

## 1. What changes on screen

| Place | What is new |
|---|---|
| Board (2D) or Space view (3D) | Cutaway cross-species cells, 6,000-cell spheroids, Voronoi/Vertex epithelia, stratified human skin blocks, pulsatile blood vessels with flowing RBCs, ontology-linked organs, firing SWC neurons and glowing cortical brain atlases |
| Player bar | Appears for active simulations; shows "slow" mark only if a slow CPU falls behind |
| Algebra list | Live cell volume/turgor, tissue hypoxic count, skin melanin/flow, systolic/diastolic pressure, glucose/insulin, neuron voltage and brain activity (throttled ≤ 10 Hz) |
| Tool strip | A "Biology" group |
| Inspector / style bar | Cutaway plane slider (`x`/`y`/`z`), layer visibility toggles (epidermis/dermis/vessels/skeleton), organelle/Uberon part hover label |
| Performance panel | Biology row (step ms, entity count, draw calls, worker status) |

## 2. Tools

| Tool | Interaction | Writes |
|---|---|---|
| Cell | Pick species preset (`animal`, `plant-guard`, `macrophage`, `bacterium`, `rbc`) | `c = Cell("plant-guard", r = 8, cut = true)` |
| Tissue | Pick `spheroid` (up to 6,000 cells), `epithelium` or `skin` | `skin = Tissue("skin", w = 400, h = 320)` |
| Vessel & Blood | Draw spline path, toggle lumen cutaway | `v = Vessel(path, r = 5, cutaway = true); b = Blood(v, 3000)` |
| Hormone | Pick pathway (`bergman` insulin–glucose, `hill`) | `h = Hormone(...)` |
| Organ | Pick curated HuBMAP HRA organ + slice plane | `org = Organ("UBERON:0000948", cut = "coronal")` |
| Neuron / Brain | Pick SWC neuron or `cortex-68` brain; click soma to stimulate | `n = Neuron("pyramidal-ca1"); Spike(n, 12)` |
| Cutaway | Drag clip plane handle directly on 3D cell, skin, vessel or organ | `obj with cut = ...` |

## 3. Default look
- **Single cells:** Translucent Fresnel membrane with crisp cutaway rim; distinct organelle silhouettes (folded cristae mitochondria, stacked Golgi, green chloroplasts, rigid outer wall on plant cells).
- **Human skin:** Layered strata (tan stratum corneum, polygonal epidermis darkening smoothly with melanin, fibrous dermis with crimson/blue capillary loops, golden hypodermis adipocytes).
- **Blood vessels & RBCs:** Pulsing elastic tube wall (cutaway lumen optional) with biconcave crimson RBC discs flowing faster in the centre than near the endothelium.
- **Neurons & brain:** Dark-slate branched `TubeGraph` lighting up with an electric cyan-to-amber depolarization wave; parcellated cortical mesh with smooth activity heatmap and white-matter tract pulses.

## 4. Accessibility & touch
- Hidden object list announces concise physiology at most once per second: `"Human skin: UV 8, capillary flow 1.5x, melanin rising"` or `"Neuron n: action potential firing at 42 Hz"`.
- Non-colour cues: shape distinctions (biconcave RBCs vs spherical glucose vs capsule hormones), numeric callouts and waveform traces.
- All cutaway handles, sliders and anatomical pick targets are ≥ 44 × 44 pt.
- Opens paused at `t = 0` so pages never autoplay motion unexpectedly (and always honours `prefers-reduced-motion`).
