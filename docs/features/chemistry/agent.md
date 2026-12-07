# Chemistry: how the AI model uses it

Companion to `design.md` and `errors.md`. The live teacher writes 1 to 5 short Solutus lines via `draw` and inspects state via `figure`.

## 1. Rules the model is told (~180 tokens, loaded with `chem-basic`)

```text
CHEMISTRY. Small molecules: mol = Molecule("CCO").
Reacting box (up to 6,000 molecules): mix = Mixture(Box((0, 0), 10, 10), { A: 2000, B: 2000 }, temp = 300).
Reactions: r = React(E + S <-> ES -> E + P, k1 = 1.2, kr = 0.3, kcat = 0.8, mode = "bdf").
Modes: "ode" (smooth), "bdf" (stiff), "ssa" (stochastic), "spatial" (colliding particles in mix).
Enzymes: enz = Enzyme(pocket = 1) or Enzyme("6PXV", style = "ribbon").
RNA/DNA: rna = Strand("AUGGCUUGCAAGUUCGGAUAA", kind = "mRNA"); rib = Ribosome(rna, gtp = 1).
Never write counts directly. Drive temp, inhibitor, or gtp with sliders (`T = 300 in 200..600`).
Read values from `figure`: mix.count("P"), r.rate, enz.bound, rib.codon, rib.peptideLength.
```

## 2. On-demand catalogue chunks

### 2.1 `chem-basic` (target 180 tokens)
```text
Molecule(smiles: Text) -> Molecule
Mixture(region: Box | Polyhedron, counts: Map, temp?: Number) -> Mixture   # max 6,000 molecules
React(equation, k?, k1?, kr?, kcat?, mode?: "ode"|"bdf"|"ssa"|"spatial") -> Reaction
lab with temp, ph, seed, mode
mix.count(s)  mix.conc(s)  mix.pressure  r.rate  r.extent
```

### 2.2 `chem-macromolecules` (target 150 tokens)
```text
Enzyme(pdbId: Text, style?: "ribbon"|"surface") -> Enzyme
Enzyme(pocket: Number, sites?: Number, km?: Number, vmax?: Number) -> Enzyme
Strand(sequence: Text, kind: "dsDNA"|"ssRNA"|"mRNA", fold?: Text) -> Strand
Ribosome(mrna: Strand, gtp?: Number) -> Ribosome
enz.bound  rib.codon  rib.aminoAcid  rib.peptideLength  dna.gc
```

## 3. What `draw` and `figure` return

```json
{
  "clock": { "t": 4.2, "playing": true, "slow": false },
  "objects": [
    { "name": "mix", "type": "Mixture", "value": "6,000 molecules (H2: 1,420, O2: 710, H2O: 3,870), T = 340 K" },
    { "name": "rib", "type": "Ribosome", "value": "codon 4 (UUC -> Phe), peptide 4 aa, active" }
  ]
}
```

## 4. Lesson snippets

### Enzyme competitive inhibition
```text
I = 0 in 0..5 step 0.1
enz = Enzyme(pocket = 1, km = 0.5, vmax = 2.0)
kin = React(E + S <-> ES -> E + P, k1 = 2, kr = 0.5, kcat = 1.2, mode = "bdf")
inh = React(E + I <-> EI, k1 = 1.5, kr = 0.4, mode = "bdf")
```

### mRNA translation at the ribosome
```text
gtp = 1 in 0.1..2 step 0.1
rna = Strand("AUGGCUUGCAAGUUCGGAUAA", kind = "mRNA")
rib = Ribosome(rna, gtp = gtp)
```
