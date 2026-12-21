# Board sheet look: requirements

The product owner asked (2026-12-21) for notebook pages (A4 or Letter sheets) to look like a page in a modern document
app: the space round the sheets the same white as the sheet, the sheet shown by a soft shadow, no grey backdrop.

### R1. Look

1. By default the backdrop round A4 and Letter sheets is the sheet's own fill (white), each sheet has a soft drop
   shadow and a faint hairline edge, and no "Page N" label is drawn inside a sheet.
2. A host sets the look through the theme: the sheet fill, the backdrop, the shadow (or none), the edge (or none) and
   the label colour (or none, the default). A value it cannot read keeps the default.
3. Both painters (WebGL 2 tiles and Canvas 2D tiles) and the CSS behind the canvas draw the same look.

### R2. Tiles

1. A sheet's shadow crosses tile edges with no seam: a tile draws the shadow of every sheet within the shadow's reach.
2. Ink outside a sheet stays hidden, and the mask that hides it keeps the shadow and the edge.
3. Adding or removing a sheet draws again the tiles its shadow reaches.

### R3. Page pictures

1. `picture()` of an A4 or Letter page uses the same look, with room round the sheets for the shadow.
