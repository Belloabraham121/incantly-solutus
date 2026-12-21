# Board style API, page pictures and page changes: requirements

The product owner asked (2026-12-21) for the Incantly board screen to have its own style panel on the right, a page
rail for notebooks and real pictures of boards on Home. The web app draws those; the board package gives it the API.

### R1. Style

1. A host reads the style of a tool, or of the selection when the tool is not an ink or shape tool and shapes are
   selected: which fields make sense (stroke colour, fill colour, fill pattern, width, pressure, opacity, dash, font,
   nib) and their values. For a selection, the fields whose values differ are listed as mixed.
2. A host sets one field. It applies to new strokes or shapes of that tool and, for a selection, to the selected shapes
   as one undo step, as the built-in bar does. A wrong value or a field the target has not is `bad_argument`.
3. A host is told of every change: a tool switch, a selection change, a change of a selected shape (an undo too) and a
   style write, from the API or the built-in bar.
4. The palette the built-in bar uses (stroke, highlight and fill colours, widths, patterns, dashes, fonts, nibs) is public.
5. Boxes (rect, ellipse, triangle, diamond, star) have a fill pattern: `solid`, `hatch` or `crosshatch`. The pen has
   pressure on or off. New shapes take an opacity.
6. `ui.styleBar: false` leaves no built-in pen bar and no style or paper strip on the board.

### R2. Page pictures

1. `picture(pageId, { width, height? })` gives a PNG data URL of the whole content of any page, current or not, fitted
   on its paper. A wrong page or size is `bad_argument`; no canvas is `render_failed`.

### R3. Page changes

1. `onPages(fn)` tells a host when the current page changes, when the list of pages or their settings change, and
   when what is on a page changes (its picture is old).
