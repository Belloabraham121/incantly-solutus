# Changelog

All notable changes to the `@incantly/*` SDK packages are documented in this file.
Every tagged release (`vX.Y.Z`) requires a complete entry in this file — validated automatically by `node tools/release-notes.mjs check` in CI and before publishing to GitHub Packages — explaining what the release entails, new features, bug fixes, performance work, and any breaking changes.

## [0.1.0] - 2026-12-13

### Release Summary

Initial private GitHub Packages SDK release (`v0.1.0`) for the `Incantly` organization. This release ships all eleven modular `@incantly/*` packages with compiled ES2022 modules, NodeNext- and Bundler-compatible TypeScript `.d.ts` declarations, strict subpath encapsulation, infinite whiteboard and A4/US Letter vertically stacked document sheets in `@incantly/board`, 2D/3D/spreadsheet/CSV interactive figures in `@incantly/sdk`, Tiptap rich-text extensions in `@incantly/tiptap`, and deterministic kernel/CAS/physics/life-science evaluation in `@incantly/kernel` and `@incantly/symbolic`.

### Features

- **Board A4 & US Letter Document Sheet Layouts (`@incantly/board`):**
  - Added `'a4'` (`794 × 1123` page units) and `'letter'` (`816 × 1056` page units) vertically stacked paper layouts alongside `'infinite'` whiteboard mode (`PageLayout`, `SheetSpec`, `sheetSpecOf`, `sheetBoxOf`, `sheetAt`, `nearestSheetBox`).
  - Added undoable `setLayout` and `addSheet` page transactions, unified the top-left `+` button to append a sheet underneath in A4/Letter mode or add a separate page in Whiteboard mode, and replaced the page menu trigger with an explicit `settings` gear icon.
  - Added strict paper-bound enforcement in A4/Letter mode across Pen, Highlighter, Shape tools (Rectangle, Ellipse, Triangle, Diamond, Star, Line, Arrow, Text, Sticky, Frame), Select drag/resize/handles, clipboard paste, and 2D/WebGL 2 tile boundary masking so strokes and shapes never start on or bleed onto the backdrop.
  - Full host customization via `createBoard(options)` for toolbar placement (`top`, `bottom`, `left`, `right`, `none`), custom SVG/DOM icon factories (`icons`), menu item transforms (`menus`), UI chrome toggles (`ui`), keybindings (`keys`), localization (`strings`), and CSS theme variables (`theme`).
- **Interactive Figure SDK & Spreadsheet CSV Import (`@incantly/sdk`, `@incantly/ui`, `@incantly/view`, `@incantly/plot`):**
  - Headless (`createHeadlessApp`) and mounted (`createApp`) figure runtime supporting Graphing, Geometry, 3D Space (`@incantly/view/gl`), Scientific Calculator, Probability, CAS, and Spreadsheet modes, iframe protocol (`connectApp` / `serveApp`), and SVG/PNG export (`exportFigure`).
  - Integrated spreadsheet CSV import (`applyImport`) with automatic header, separator, and decimal detection plus single-step undo and curve-fitting (`PointsFrom`, `FitLine`).
- **Deterministic Kernel, Symbolic CAS, Physics, Audio & Life-Science Slice (`@incantly/kernel`, `@incantly/symbolic`, `@incantly/modes`, `@incantly/audio`):**
  - DOM-free formula language, dependency graph, deterministic clock, explicit `StateMachine` contracts, 2D/3D rigid/soft/fluid physics, on-demand symbolic CAS (`@incantly/symbolic`), Tone.js sound engine (`@incantly/audio`), and mode gates (`@incantly/modes`).
  - Added the initial life-science command slice: aqueous acid/base equilibrium and titration (`Water` pH/phase, `Titration`), osmotic cell solver (`Cell` across six presets), Hardy-Weinberg (`Allele`), logistic population curves (`Grow` with automatic scene bounds), muscle force-length (`Sarcomere`), and multi-locus `Punnett` squares.
- **Rich-Text & Agent Integration (`@incantly/tiptap`, `@incantly/teacher`):**
  - `@incantly/tiptap` ProseMirror/Tiptap nodes (`IncantlyFigure`, `IncantlyFormula`) and Markdown round-trip helpers.
  - `@incantly/teacher` streaming figure/board toolset, prompt catalogue builder, and turn loop.
- **Private GitHub Packages Release Pipeline:**
  - Out-of-place ESM + `.d.ts` compiler (`tools/build-packages.mjs`), isolated tarball consumer verifier (`tools/check-pack.mjs`), release-notes validator (`tools/release-notes.mjs`), and org-guarded GitHub Actions publisher (`.github/workflows/release.yml`).

### Bug Fixes

- **Selected Shape Resize Flip (`@incantly/board`):** Fixed `SelectTool` handle resizing so dragging a selected rectangle or box handle past its opposite edge smoothly flips across the anchor edge (including grid/guide snapping and `Shift` aspect-ratio lock) instead of clamping stuck at 1 unit.
- **A4/Letter Vertical Scroll Bounce Glitch (`@incantly/board`):** Fixed trackpad and mouse-wheel brisk vertical scrolling (`|deltaY| >= 40` with `deltaX === 0`) being misclassified as a wheel-notch zoom event and fighting document bounds; explicit `Ctrl`/`Cmd` pinch events are now tagged (`pinch: true`), while A4/Letter wheel and two-finger scroll pan strictly vertically at locked document-fit zoom.
- **New-Sheet Tile Flicker & Retina Scroll Pop-In (`@incantly/board`):** Scoped store diff tile invalidation when `sheets` changes so only newly added or removed sheet bounds are invalidated (keeping existing pages cached), allowed blank paper tiles in A4/Letter mode to finish within a single frame budget without breaking the Whiteboard 6-tile/4ms slice budget, and matched the `.ib-view` backdrop (`#e9ecf1`) to A4/Letter sheets.

### Performance

- Zero heap allocations on pointer input and frame-loop hot paths (`ReusedSample`, `ClampedSample`, pooled tile/overlay lists).
- WebGL 2 hardware-accelerated tile raster with automatic Canvas 2D fallback and 4ms per-frame heavy-tile time slicing.
- Sub-millisecond evaluation across closed-form chemistry/biology commands and Newton weak-acid root solver.

### Packages

- `@incantly/kernel@0.1.0`
- `@incantly/modes@0.1.0`
- `@incantly/plot@0.1.0`
- `@incantly/symbolic@0.1.0`
- `@incantly/view@0.1.0`
- `@incantly/ui@0.1.0`
- `@incantly/audio@0.1.0`
- `@incantly/sdk@0.1.0`
- `@incantly/board@0.1.0`
- `@incantly/tiptap@0.1.0`
- `@incantly/teacher@0.1.0`
