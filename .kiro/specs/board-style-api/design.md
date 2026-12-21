# Board style API, page pictures and page changes: design

| Part | File | Job |
|---|---|---|
| Style | `packages/board/src/core/style.ts` | `readStyle`, `writeStyle`, `StyleWatch`, `STYLE_PALETTE`; DOM-free, headless boards have it |
| Fill pattern | `packages/board/src/core/paint.ts`, `core/kinds/boxes.ts` | `FillStyle`, `hatchPath`; a box's `fillStyle` prop (default `solid`) |
| Pressure, opacity | `core/tools/pen.ts`, `core/tools/shape.ts`, `core/edit.ts` | Pen pressure off gives full pressure at every sample; `opacity` on new shapes and in `styleShapes` |
| Page pictures | `packages/board/src/web/picture.ts` | `pagePicture`: the page's shapes through `drawItems2D` on its paper (`drawBackground2D`, `drawSheetMask2D`) |
| Page changes | `packages/board/src/core/page-watch.ts` | `watchPages`: `current`, `list`, `content` |
| Board, view | `web/create-board.ts`, `web/board-view.ts` | `style`, `setStyle`, `onStyle`, `palette`, `picture`, `onPages` |

No new state machine: the style is data (`ToolStyles`) and the listeners are a list. The hatch lines are path parts
in the shape's own coordinates, so every painter draws them with no change. The lines take the outline's colour over
the fill colour; with fill `none` only the lines show.
