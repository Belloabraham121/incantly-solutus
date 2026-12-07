# Biology: how the AI model uses it

Companion to `design.md` and `errors.md`. The live teacher writes 1 to 5 short Solutus lines via `draw` and reads live physiology via `figure`.

## 1. Rules the model is told (~200 tokens, loaded with `bio-cells`)

```text
BIOLOGY. Cross-species cells: c = Cell("animal"|"plant-guard"|"macrophage"|"bacterium"|"rbc", r = 8, cut = true).
Tissues (up to 6,000 cells): sph = Tissue("spheroid", count = 6000); epi = Tissue("epithelium", count = 5000).
Human skin: skin = Tissue("skin", w = 400, h = 320, uv = uv, temp = temp).
Blood & hormones: v = Vessel(path, r = 5, cutaway = true); b = Blood(v, 6000); h = Hormone(gland, v, cell, feedback = "bergman").
Organs & brain: org = Organ("UBERON:0000948", cut = "coronal"); n = Neuron("pyramidal-ca1"); Spike(n, 12); br = Brain("cortex-68").
Never write live state (volume, pressure, voltage). Drive sliders: osmolarity, uv, temp, plaque, hr, meal, sensitivity.
Read live values from `figure`: c.volume, c.turgor, skin.melanin, v.pressure, h.glucose, n.voltage, br.activity.
```

## 2. On-demand catalogue chunks

### 2.1 `bio-cells` (target 160 tokens)
```text
Cell(species: "animal"|"plant-guard"|"macrophage"|"bacterium"|"rbc", r?, cut?: Bool) -> Cell
cell with osmolarity, cut, showOrganelles
cell.volume  cell.turgor  cell.lysed
```

### 2.2 `bio-tissues` (target 160 tokens)
```text
Tissue("spheroid", count?, r?, o2?) -> Tissue          # max 6,000 cells
Tissue("epithelium", count?, w?, h?) -> Tissue         # max 5,000 cells
Tissue("skin", w?, h?, uv?, temp?) -> Tissue           # epidermis + dermis + hypodermis + capillaries
t.count  t.hypoxic  t.melanin  t.flow
```

### 2.3 `bio-vascular` (target 150 tokens)
```text
Vessel(path: List<Point|Point3>, r, hr?, plaque?, cutaway?: Bool) -> Vessel
Blood(vessel: Vessel, count) -> Blood                  # max 6,000 RBCs
Hormone(gland, vessel, target, feedback?: "bergman"|"hill", meal?, sensitivity?) -> Hormone
v.pressure  v.flow  b.speed  h.glucose  h.insulin  h.receptorBound
```

### 2.4 `bio-neuro` (target 150 tokens)
```text
Organ(uberonId: Text, cut?: "none"|"sagittal"|"coronal"|"axial") -> Organ
Neuron(presetOrSwc: Text) -> Neuron                    # max 5,000 compartments
Spike(n: Neuron, current: Number)
Brain(atlas: "cortex-68", model?: "wilson-cowan"|"jansen-rit", coupling?) -> Brain
n.voltage  n.spikes  br.activity
```

## 3. What `draw` and `figure` return

```json
{
  "clock": { "t": 6.0, "playing": true, "slow": false },
  "objects": [
    { "name": "skin", "type": "Tissue", "value": "skin block, UV 8, 34 °C, capillary flow 1.48x, epidermal melanin 0.62" },
    { "name": "v", "type": "Vessel", "value": "artery r = 5 μm, 118/76 mmHg, 6,000 RBCs, plaque 0%" }
  ]
}
```

## 4. Lesson snippets

### Human skin UV & thermoregulation
```text
uv = 3 in 0..11 step 1
temp = 24 in 5..45 step 1
skin = Tissue("skin", w = 400, h = 320, uv = uv, temp = temp)
```

### Plant vs animal cell osmosis
```text
osm = 180 in 100..600 step 10
plant = Cell("plant-guard", r = 8, cut = true) with osmolarity = osm
animal = Cell("animal", r = 8, cut = true) with osmolarity = osm
```

### Insulin–glucose endocrine feedback
```text
meal = 1.5 in 0..3 step 0.1
sens = 1.0 in 0.1..1.5 step 0.05
v = Vessel([(-24, 0), (0, 6), (24, 0)], r = 5, cutaway = true)
rbc = Blood(v, 2000)
ins = Hormone(Circle((-36, 0), 8), v, Cell("animal", r = 9, cut = true), feedback = "bergman", meal = meal, sensitivity = sens)
```
