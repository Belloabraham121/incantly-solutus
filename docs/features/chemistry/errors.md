# Chemistry: errors

Companion to `design.md`. Uses the standard error format in `docs/features/errors/design.md`. The area code letter for chemistry is **M** (for molecules). In the kernel's code table, new chemistry kinds take the block from **`C150`**.

## 1. Errors (line refused, `ok: false`, nothing changed)

| Code | Kind | Phase | When | Recovery | Hint and suggestion |
|---|---|---|---|---|---|
| M001 | `bad_smiles` (`C150`) | parse | Invalid SMILES syntax, unclosed ring/branch or unknown element symbol | `fix_line` | Names the bad token and position; e.g. "Unclosed ring `1` in SMILES." |
| M002 | `bad_reaction_syntax` (`C151`) | parse | Malformed reaction arrow or missing reactant/product in `React(...)` | `fix_line` | "Use `->` or `<->`, e.g. `React(2 H2 + O2 -> 2 H2O, k = 0.04)`." |
| M003 | `bad_rate_constant` (`C152`) | typecheck | Negative or non-finite `k`, `k1`, `kr`, `kcat`, `km`, `vmax` or `temp <= 0` | `fix_line` | Names the allowed range (`> 0` for Kelvin and Michaelis constants) |
| M004 | `unknown_species` (`C153`) | resolve | `mix.count("NaCl")` or reaction references a species not declared in the mixture | `use_suggestion` | Lists closest declared species names |
| M005 | `bad_base_sequence` (`C154`) | typecheck | Invalid nucleotide letter (`T` in `mRNA`/`ssRNA` or `U` in `dsDNA`, or non-AUGCT character) | `use_suggestion` | "RNA uses A, U, G, C (not T)." Suggests corrected sequence |
| M006 | `bad_fold_brackets` (`C155`) | typecheck | Dot-bracket `fold` length != sequence length or mismatched `(` / `)` | `fix_line` | Names the mismatched index |
| M007 | `not_mrna` (`C156`) | typecheck | `Ribosome(s)` where `s` is not an `mRNA` `Strand` | `use_suggestion` | "Ribosome reads mRNA. Pass `kind = \"mRNA\"` on the strand." |
| M008 | `unknown_pdb_asset` (`C157`) | resolve | `Enzyme("XXXX")` not in curated `.bcif` manifest | `use_suggestion` | Suggests `Enzyme(pocket = 1)` procedural fallback or nearest manifest ID |
| M009 | `read_only` | commit | Writing `mix.count("H2") = 5` or `rib.codon = 3` directly | `use_suggestion` | "The solver updates counts. Change initial values at `t = 0` or adjust a rate slider." |
| M010 | `reserved_name` | resolve | Defining `lab` | `rewrite` | Pick another name |
| M011 | `cycle` | commit | A reaction rate depends cyclically on a non-state definition | `rewrite` | Names the dependency chain |
| M012 | `bad_property_value` | typecheck | `ph` outside `0..14`, `mode` not in `"ode" \| "bdf" \| "ssa" \| "spatial"`, `gtp < 0` | `fix_line` | `expected` lists valid values |
| M013 | `limit` | plan | Over 6,000 molecules, > 128 species, > 256 reactions, > 10,000 residues or > 5,000 nt | `rewrite` | Reports exact hard limit and current count |
| M014 | `no_matching_form` | typecheck | Wrong argument types to any chemistry command | `choose_form` | Lists accepted command forms |
| M015 | `mode_forbids` | plan | Chemistry line in exam mode that disables it | `report` | As in `app-modes` |

## 2. Undefined values
- `r.equilibrium` when a reaction is irreversible (`->` with `kr = 0`): `undefined` with reason `irreversible`.
- `rib.aminoAcid` when `rib.codon` hits a stop codon (`UAA`, `UAG`, `UGA`): `undefined` with reason `stop_codon`.

## 3. Notices (line accepted, fact reported)
- `unbalanced_stoichiometry`: atom counts differ across `->`; solver still runs using declared coefficients, with a warning so teachers can intentionally demonstrate balancing.
- `ssa_tau_leap`: reaction events exceeded 6,000/frame; switched deterministically to bounded tau-leaping.
- `offline_enzyme_fallback`: `.bcif` asset unavailable offline; rendered procedural catalytic pocket with identical kinetic state.

## 4. Runtime reports
- `stiff_step_reduced`: BDF2 sub-stepped to keep concentrations non-negative; film stays exact.
- `chemistry_slow`: worker exceeded 6 ms frame budget on a slow CPU; player bar shows the "slow" mark, never skips steps.
