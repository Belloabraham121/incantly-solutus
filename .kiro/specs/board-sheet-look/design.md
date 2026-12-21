# Board sheet look: design

| Part | File | Job |
|---|---|---|
| Look | `packages/board/src/web/painter-2d.ts` | `SheetLook`, `DEFAULT_SHEET_LOOK`, `sheetReach`; `drawBackground2D` and `drawSheetMask2D` take the look |
| Theme | `packages/board/src/web/ui/theme.ts` | `--ib-sheet-fill`, `--ib-sheet-backdrop`, `--ib-sheet-shadow`, `--ib-sheet-edge`, `--ib-sheet-label`; `sheetLookOf(vars)` reads them |
| Painters | `web/painter.ts`, `web/painter-gl.ts` | `setSheetLook` on the painter and on both rasters, as `setImages` is |
| CSS | `web/ui/styles.ts` | `.ib-view[data-layout=a4/letter]` background is `var(--ib-sheet-backdrop)` |
| Pictures | `web/picture.ts` | the look, and the area grown by the shadow's reach |

Everything outside the sheets is drawn in one pass under a clip of the tile minus the sheets (even-odd): the backdrop,
then the shadow of every sheet within reach, then the edges just outside each sheet. The background pass runs it first
and draws the sheets' fill and paper over it; the mask pass after the ink runs it again, so ink outside a sheet is
hidden and the shadow is whole. The shadow is drawn from page coordinates with gradients (four sides, four corners, a
Gaussian ramp worked out once when the look is read), not the canvas's own `shadowBlur`, so neighbouring tiles agree
pixel for pixel. No new state machine: the look is data, fixed when the board is made.
