# Chemistry: what the learner sees and does

Companion to `design.md`. Consistent across the studio, `createApp` embeds and inline Tiptap figures.

## 1. What changes on screen

| Place | What is new |
|---|---|
| Board (2D) or Space view (3D) | Instanced molecules (CPK colours), reaction sparks on collision, enzyme ribbons/pockets, colour-coded A/U/G/C/T strands and stepping ribosomes |
| Player bar | Appears when `Mixture`, `Reaction` or `Ribosome` is active; shows "slow" mark only if a slow CPU falls behind |
| Algebra list | Live counts, molarity, reaction rate, bound-enzyme fraction and current codon/amino acid (throttled to ≤ 10 Hz) |
| Tool strip | A "Chemistry" group |
| Performance panel | Chemistry row (step ms, molecule/event count, draw calls) |

## 2. Tools

| Tool | Interaction | Writes |
|---|---|---|
| Molecule | Enter SMILES or pick preset (water, ethanol, glucose, ATP) | `m = Molecule("CCO")` |
| Mixture | Drag a box, pick species counts | `mix = Mixture(Box(...), { A: 2000, B: 2000 })` |
| Reaction | Pick template (reversible, Michaelis–Menten, inhibition) | `r = React(...)` |
| Enzyme | Pick curated PDB protein or procedural pocket | `enz = Enzyme(...)` |
| RNA / DNA | Enter sequence or pick gene snippet | `rna = Strand("...", kind = "mRNA")` |
| Cutaway | Drag clip slider on 3D protein/pocket | `enz with cut = 0.5` |

## 3. Default look
- **Atoms:** CPK standard palette (C charcoal, O red, N blue, H white, P orange, S yellow) drawn in 1 instanced batch.
- **Proteins:** Alpha helices in teal, beta sheets in amber arrows, coils in muted slate; bound ligands highlighted with a crisp halo.
- **RNA/DNA:** Backbone ribbon with colour-coded base rungs (A green, U/T coral, G gold, C blue); active ribosome codon bracketed clearly.

## 4. Accessibility & touch
- Hidden object list announces concise summaries at most once per second: `"Mixture mix: 6,000 molecules, 64% product H2O, 340 K"` or `"Ribosome at codon 4, adding Phenylalanine"`.
- Non-colour cues: shape/size distinctions for species and letter labels on nucleotide rungs.
- All interactive sliders, cutaway handles and molecule pick targets are ≥ 44 × 44 pt.
- Opens paused at `t = 0` (especially with reduced motion enabled).
