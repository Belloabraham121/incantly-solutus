# Biology: errors

Companion to `design.md`. Uses the standard error format in `docs/features/errors/design.md`. The area code letter for biology is **L** (for life). In the kernel's code table, new biology kinds take the block from **`C170`**.

## 1. Errors (line refused, `ok: false`, nothing changed)

| Code | Kind | Phase | When | Recovery | Hint and suggestion |
|---|---|---|---|---|---|
| L001 | `unknown_cell_species` (`C170`) | typecheck | `Cell("...")` with an unknown species preset | `use_suggestion` | Lists `"animal"`, `"plant-guard"`, `"macrophage"`, `"bacterium"`, `"rbc"` |
| L002 | `unknown_tissue_kind` (`C171`) | typecheck | `Tissue("...")` with an unknown kind | `use_suggestion` | Lists `"spheroid"`, `"epithelium"`, `"skin"` |
| L003 | `bad_vessel_path` (`C172`) | typecheck | `Vessel(path, r)` with fewer than 2 points, self-zero-length segment or `r <= 0` | `fix_line` | Names the offending segment or radius range |
| L004 | `not_a_vessel` (`C173`) | typecheck | `Blood(x, count)` where `x` is not a `Vessel` | `use_suggestion` | "Blood flows inside a Vessel. Create `v = Vessel(...)` first." |
| L005 | `bad_hormone_route` (`C174`) | typecheck | `Hormone(gland, vessel, target)` missing a valid vessel or target cell/compartment | `fix_line` | Names which argument is missing or wrong type |
| L006 | `unknown_organ_id` (`C175`) | resolve | `Organ("UBERON:...")` not found in the curated HuBMAP HRA manifest | `use_suggestion` | Suggests closest curated organ Uberon ID / common name |
| L007 | `bad_swc_tree` (`C176`) | parse | SWC neuron tree has a parent cycle, negative radius, or disconnected root | `fix_line` | Names the offending compartment ID |
| L008 | `not_a_neuron` (`C177`) | typecheck | `Spike(x, current)` where `x` is not a `Neuron` | `use_suggestion` | "Spike stimulates a Neuron. Create `n = Neuron(...)` first." |
| L009 | `cfl_unstable` (`C178`) | plan | Explicit diffusion coefficient + timestep violates CFL stability bound ($D \Delta t / \Delta x^2 > 1/6$) | `fix_line` | Suggests stable diffusion coefficient or smaller timestep |
| L010 | `read_only` | commit | Writing `c1.volume = 2`, `v.pressure = 120`, or `n.voltage = 30` directly | `use_suggestion` | "The solver owns live state. Drive parameters (`osmolarity`, `hr`, `plaque`, `Spike`) instead." |
| L011 | `reserved_name` | resolve | Defining `bio` | `rewrite` | Pick another name |
| L012 | `bad_property_value` | typecheck | `uv` outside `0..15`, `plaque` outside `0..0.95`, `hr` outside `20..240`, `osmolarity <= 0` | `fix_line` | `expected` gives valid physiological range |
| L013 | `limit` | plan | Over 6,000 spheroid cells, > 5,000 epithelial cells, > 6,000 RBCs, > 1,024 vessel segments, > 5,000 neuron compartments, or PDE grid > 64² / 32³ | `rewrite` | Reports exact hard limit and current count |
| L014 | `no_matching_form` | typecheck | Wrong argument types to any biology command | `choose_form` | Lists accepted command forms |
| L015 | `mode_forbids` | plan | Biology line in exam mode that disables it | `report` | As in `app-modes` |

## 2. Undefined values
- `c1.turgor` on an animal cell or macrophage (no cell wall): `undefined` with reason `no_cell_wall`.
- `n.firingRate` when no action potential has occurred yet: `0` (defined); `n.velocity` on a single-compartment soma: `undefined` with reason `no_axon`.

## 3. Notices (line accepted, fact reported)
- `atlas_lod_reduced`: organ or cortical mesh decimated to stay within the 200,000-triangle figure budget.
- `offline_anatomy_proxy`: curated `.glb` organ unavailable offline; rendered schematic procedural proxy.
- `vessel_plaque_severe`: `plaque >= 0.75` produces high-velocity stenotic jet; laminar Poiseuille approximation noted.

## 4. Runtime reports
- `cell_lysed`: animal cell exceeded osmotic lysis threshold (`volume > 1.8`); cell marked lysed and membrane ruptures visually without crashing the solver.
- `biology_slow`: worker exceeded 6–8 ms frame budget on a slow CPU; player bar shows the "slow" mark, never skips steps.
