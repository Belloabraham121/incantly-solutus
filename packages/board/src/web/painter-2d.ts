/**
 * The Canvas 2D drawing of the board's painter: the backup for the WebGL 2 tiles (`render_failed`, design 3), and the
 * drawing of the live layer and the overlay, which are always 2D. A stroke's triangles all have the same winding, so
 * one nonzero fill of all of them is the union: overlapping pieces of one stroke draw once, even with opacity.
 */
import { TILE_PX, tileBox } from '../core/draw';
import { GRID_UNITS } from '../core/snap';
import type { PageBackground, SheetSpec } from '../core/types';
import type { DrawItem, Tile, TileContent } from '../core/draw';
import { cssFontFor } from '../core/text';
import { PATH_CLOSE, PATH_CUBIC, PATH_LINE, PATH_MOVE } from '../core/paint';
import type { ClipBox, ImagePart, Part, PathPart, ShapeItem } from '../core/paint';
import { boardError, DONE, ok } from '../core/errors';
import type { BoardResult } from '../core/errors';

/** Extra pixels kept round a tile's 512 so smooth scaling at the edges finds its neighbour's pixels. */
export const TILE_GUTTER = 2;
export const TILE_SIZE = TILE_PX + 2 * TILE_GUTTER;

/** Gives the picture of an image asset, or null while it is not ready (a grey box is drawn then). */
export type ImageLookup = (asset: string) => CanvasImageSource | null;

const noImages: ImageLookup = () => null;

/** What both rasters (GPU and 2D) do for the painter. */
export interface TileRaster {
  /** Where the pictures of image shapes come from. */
  setImages(lookup: ImageLookup): void;
  /** How A4 and Letter sheets look; tiles drawn before keep the old look until they are drawn again. */
  setSheetLook(look: SheetLook): void;
  /**
   * Draws a tile's picture from its content. A raster that can draw in slices stops after `until` (a `performance.now`
   * time) and goes on when it is called again for the same tile and content; the others draw it all.
   */
  render(tile: Tile, content: TileContent, until?: number): BoardResult<undefined>;
  /** Gives back a tile's picture. */
  release(tile: Tile): void;
  /** The drawing surface is `devW × devH` device pixels. */
  resize(devW: number, devH: number): BoardResult<undefined>;
  /** Puts the shown tiles on the screen. `zoom` is CSS pixels per page unit. */
  compose(tiles: readonly Tile[], camX: number, camY: number, zoom: number, dpr: number): BoardResult<undefined>;
  dispose(): void;
}

/** The distance between the lines of the `lines` paper, in page units (the grid and dots use `GRID_UNITS`, which snapping follows). */
export const RULE_UNITS = 32;
/** Paper finer than this many device pixels is not drawn: it would be a grey wash. */
const PAPER_MIN_PX = 5;
const PAPER_COLOR = 'rgba(110,118,135,0.30)';

/** A sheet's drop shadow: its offset and blur in page units, and its colour ramp from the full colour at `0` to clear at the end. */
export interface SheetShadow {
  readonly x: number;
  readonly y: number;
  readonly blur: number;
  /** Colours across the blur, from the shadow's own colour (inside) to clear (outside): a Gaussian edge, worked out once. */
  readonly ramp: readonly string[];
  /** The shadow's own colour, for a blur too small for a ramp. */
  readonly color: string;
}

/** How A4 and Letter sheets look (design 10, "Sheet look"): read from the theme by `sheetLookOf`. */
export interface SheetLook {
  readonly fill: string;
  /** The desk round the sheets. */
  readonly backdrop: string;
  readonly shadow: SheetShadow | null;
  /** A one-pixel line just outside each sheet, or none. */
  readonly edge: string | null;
  /** The colour of a "Page N" label in a sheet's corner, or none. */
  readonly label: string | null;
}

/** The Gaussian edge of a blur: 0 is the full colour, 1 is clear; `steps + 1` stops over two blur radii. */
export function shadowRamp(r: number, g: number, b: number, a: number, steps = 8): string[] {
  // Abramowitz and Stegun 7.1.26: erf to 1.5e-7, plenty for eight-bit colour
  const erf = (x: number): number => {
    const t = 1 / (1 + 0.3275911 * Math.abs(x));
    const y = 1 - ((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t * Math.exp(-x * x);
    return x < 0 ? -y : y;
  };
  // the blur's span is two blur radii, the blur radius is two sigma (as CSS draws a box shadow): u runs from -2 to 2 sigma
  const cover = (u: number): number => 0.5 * (1 - erf(u / Math.SQRT2));
  const hi = cover(-2);
  const lo = cover(2);
  const out: string[] = [];
  for (let i = 0; i <= steps; i++) {
    const k = (cover(-2 + (4 * i) / steps) - lo) / (hi - lo);
    out.push(`rgba(${r},${g},${b},${Math.round(a * k * 10000) / 10000})`);
  }
  return out;
}

/** The default look: the desk the sheet's own white, a soft shadow and a hairline edge, no label. */
export const DEFAULT_SHEET_LOOK: SheetLook = Object.freeze({
  fill: '#ffffff',
  backdrop: '#ffffff',
  shadow: Object.freeze({ x: 0, y: 2, blur: 12, ramp: Object.freeze(shadowRamp(0, 0, 0, 0.08)), color: 'rgba(0,0,0,0.08)' }),
  edge: 'rgba(0,0,0,0.06)',
  label: null,
});

/** How far past a sheet's edge its look draws, in page units at `scale` device pixels a page unit (the edge is one device pixel). */
export function sheetReach(look: SheetLook, scale = 1): number {
  const s = look.shadow;
  const shadow = s === null ? 0 : s.blur + Math.max(Math.abs(s.x), Math.abs(s.y));
  return shadow + 1 / Math.max(scale, 1e-6) + 1;
}

function drawPattern(
  ctx: CanvasRenderingContext2D,
  background: PageBackground,
  scale: number,
  x0: number,
  y0: number,
  minX: number,
  minY: number,
  maxX: number,
  maxY: number,
  originX: number,
  originY: number,
  pxW: number,
  pxH: number,
): void {
  if (background === 'none') return;
  const unit = background === 'lines' ? RULE_UNITS : GRID_UNITS;
  const step = unit * scale;
  if (!(step >= PAPER_MIN_PX)) return;
  ctx.fillStyle = PAPER_COLOR;
  const firstX = originX + Math.ceil((minX - originX) / unit) * unit;
  const firstY = originY + Math.ceil((minY - originY) / unit) * unit;
  if (background === 'dots') {
    const r = Math.max(1, Math.min(2.2, step * 0.06));
    for (let y = firstY; y < maxY; y += unit) {
      for (let x = firstX; x < maxX; x += unit) {
        ctx.beginPath();
        ctx.arc((x - x0) * scale, (y - y0) * scale, r, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  } else {
    const xStart = Math.max(0, Math.floor((minX - x0) * scale));
    const xSpan = Math.min(pxW, Math.ceil((maxX - x0) * scale)) - xStart;
    const yStart = Math.max(0, Math.floor((minY - y0) * scale));
    const ySpan = Math.min(pxH, Math.ceil((maxY - y0) * scale)) - yStart;
    if (xSpan > 0) for (let y = firstY; y < maxY; y += unit) ctx.fillRect(xStart, Math.round((y - y0) * scale), xSpan, 1);
    if (background === 'grid' && ySpan > 0) for (let x = firstX; x < maxX; x += unit) ctx.fillRect(Math.round((x - x0) * scale), yStart, 1, ySpan);
  }
}

/** Fills `l, t, r, b` (device pixels) with a shadow: a solid middle, gradient sides and corners, `blur` device pixels each way of the edge. */
function fillShadow(ctx: CanvasRenderingContext2D, shadow: SheetShadow, l: number, t: number, r: number, b: number, blur: number): void {
  const B = Math.min(blur, (r - l) / 2, (b - t) / 2);
  if (!(B >= 0.5)) {
    ctx.fillStyle = shadow.color;
    ctx.fillRect(l, t, r - l, b - t);
    return;
  }
  const ramp = shadow.ramp;
  const last = ramp.length - 1;
  const stops = (g: CanvasGradient): CanvasGradient => {
    for (let i = 0; i <= last; i++) g.addColorStop(i / last, ramp[i] as string);
    return g;
  };
  const il = l + B;
  const it = t + B;
  const ir = r - B;
  const ib = b - B;
  const span = 2 * B;
  ctx.fillStyle = ramp[0] as string;
  if (ir > il && ib > it) ctx.fillRect(il, it, ir - il, ib - it);
  if (ir > il) {
    ctx.fillStyle = stops(ctx.createLinearGradient(0, it, 0, it - span));
    ctx.fillRect(il, it - span, ir - il, span);
    ctx.fillStyle = stops(ctx.createLinearGradient(0, ib, 0, ib + span));
    ctx.fillRect(il, ib, ir - il, span);
  }
  if (ib > it) {
    ctx.fillStyle = stops(ctx.createLinearGradient(il, 0, il - span, 0));
    ctx.fillRect(il - span, it, span, ib - it);
    ctx.fillStyle = stops(ctx.createLinearGradient(ir, 0, ir + span, 0));
    ctx.fillRect(ir, it, span, ib - it);
  }
  for (const [cx, cy, sx, sy] of [[il, it, -1, -1], [ir, it, 1, -1], [il, ib, -1, 1], [ir, ib, 1, 1]] as const) {
    ctx.fillStyle = stops(ctx.createRadialGradient(cx, cy, 0, cx, cy, span));
    ctx.fillRect(sx < 0 ? cx - span : cx, sy < 0 ? cy - span : cy, span, span);
  }
}

/**
 * Everything outside the sheets in one `size × size` tile at `(x0, y0)`: the backdrop, the shadow of every sheet whose
 * shadow reaches the tile (not only the sheets in it, so tiles meet with no seam), and the edge just outside each sheet,
 * all under a clip of the tile minus the sheets. Drawn from page coordinates, so neighbouring tiles agree.
 */
function drawOutside(ctx: CanvasRenderingContext2D, scale: number, x0: number, y0: number, size: number, sheet: SheetSpec, look: SheetLook): void {
  const endX = x0 + size / scale;
  const endY = y0 + size / scale;
  const halfW = sheet.width / 2;
  const pitch = sheet.height + sheet.gap;
  const reach = sheetReach(look, scale);
  const firstIdx = Math.max(0, Math.floor((y0 - reach) / pitch));
  const lastIdx = Math.min(sheet.count - 1, Math.floor((endY + reach) / pitch));
  const nearX = halfW + reach >= x0 && -halfW - reach <= endX;
  const pw = sheet.width * scale;
  const ph = sheet.height * scale;
  const px = (-halfW - x0) * scale;
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.beginPath();
  ctx.rect(0, 0, size, size);
  if (nearX) for (let i = firstIdx; i <= lastIdx; i++) ctx.rect(px, (i * pitch - y0) * scale, pw, ph);
  ctx.clip('evenodd');
  ctx.fillStyle = look.backdrop;
  ctx.fillRect(0, 0, size, size);
  if (nearX) {
    const shadow = look.shadow;
    for (let i = firstIdx; i <= lastIdx; i++) {
      const py = (i * pitch - y0) * scale;
      if (shadow !== null) {
        const sx = px + shadow.x * scale;
        const sy = py + shadow.y * scale;
        fillShadow(ctx, shadow, sx, sy, sx + pw, sy + ph, shadow.blur * scale);
      }
      if (look.edge !== null) {
        ctx.strokeStyle = look.edge;
        ctx.lineWidth = 1;
        ctx.strokeRect(px - 0.5, py - 0.5, pw + 1, ph + 1);
      }
    }
  }
  ctx.restore();
}

/**
 * The page's paper in one tile (BR-18): `grid` lines, `dots` at the grid's crossings, or ruled `lines`, all on multiples of
 * the spacing in page units, so tiles meet. When `sheet` is set (A4 or Letter), renders a vertical stack of paper sheets
 * in `look` (design 10, "Sheet look") with the chosen pattern clipped inside each sheet.
 */
export function drawBackground2D(
  ctx: CanvasRenderingContext2D,
  background: PageBackground,
  scale: number,
  x0: number,
  y0: number,
  size = TILE_SIZE,
  sheet?: SheetSpec,
  look: SheetLook = DEFAULT_SHEET_LOOK,
): void {
  const endX = x0 + size / scale;
  const endY = y0 + size / scale;
  if (sheet === undefined) {
    if (background === 'none') return;
    ctx.save();
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    drawPattern(ctx, background, scale, x0, y0, x0, y0, endX, endY, 0, 0, size, size);
    ctx.restore();
    return;
  }
  drawOutside(ctx, scale, x0, y0, size, sheet, look);
  ctx.save();
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  const halfW = sheet.width / 2;
  const pitch = sheet.height + sheet.gap;
  const firstIdx = Math.max(0, Math.floor(y0 / pitch));
  const lastIdx = Math.min(sheet.count - 1, Math.floor(endY / pitch));
  for (let i = firstIdx; i <= lastIdx; i++) {
    const sy0 = i * pitch;
    const sy1 = sy0 + sheet.height;
    if (sy1 < y0 || sy0 > endY || halfW < x0 || -halfW > endX) continue;
    const px = (-halfW - x0) * scale;
    const py = (sy0 - y0) * scale;
    const pw = sheet.width * scale;
    const ph = sheet.height * scale;
    ctx.fillStyle = look.fill;
    ctx.fillRect(px, py, pw, ph);
    if (background !== 'none') {
      ctx.save();
      ctx.beginPath();
      ctx.rect(px, py, pw, ph);
      ctx.clip();
      drawPattern(ctx, background, scale, x0, y0, Math.max(x0, -halfW), Math.max(y0, sy0), Math.min(endX, halfW), Math.min(endY, sy1), -halfW, sy0, size, size);
      ctx.restore();
    }
    if (look.label !== null && scale >= 0.35) {
      ctx.fillStyle = look.label;
      ctx.font = `${Math.round(12 * scale)}px system-ui, sans-serif`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`Page ${i + 1}`, px + pw - 18 * scale, py + ph - 12 * scale);
    }
  }
  ctx.restore();
}

/** True when any part of a `size × size` tile at `(x0, y0)` extends outside the paper sheets onto the backdrop or inter-sheet gap. */
export function tileMeetsSheetOutside(scale: number, x0: number, y0: number, size: number, sheet: SheetSpec): boolean {
  const endX = x0 + size / scale;
  const endY = y0 + size / scale;
  const halfW = sheet.width / 2;
  if (x0 < -halfW || endX > halfW || y0 < 0) return true;
  const pitch = sheet.height + sheet.gap;
  const firstIdx = Math.floor(y0 / pitch);
  const lastIdx = Math.floor(endY / pitch);
  if (lastIdx >= sheet.count || firstIdx !== lastIdx) return true;
  return endY > firstIdx * pitch + sheet.height;
}

/** Hides everything drawn outside the stacked sheets: the backdrop, the sheets' shadows and edges are drawn there again, over ink and shapes. */
export function drawSheetMask2D(
  ctx: CanvasRenderingContext2D,
  scale: number,
  x0: number,
  y0: number,
  size: number,
  sheet: SheetSpec,
  look: SheetLook = DEFAULT_SHEET_LOOK,
): void {
  if (!tileMeetsSheetOutside(scale, x0, y0, size, sheet)) return;
  drawOutside(ctx, scale, x0, y0, size, sheet, look);
}

/** One nonzero fill of the triangles `indices[from..to)` of `vertices` (x, y pairs), in the context's current transform. */
export function fillTriangles(ctx: CanvasRenderingContext2D, vertices: Float32Array, indices: Uint32Array, from: number, to: number): void {
  if (to <= from) return;
  ctx.beginPath();
  for (let i = from; i + 2 < to; i += 3) {
    const a = (indices[i] as number) * 2;
    const b = (indices[i + 1] as number) * 2;
    const c = (indices[i + 2] as number) * 2;
    ctx.moveTo(vertices[a] as number, vertices[a + 1] as number);
    ctx.lineTo(vertices[b] as number, vertices[b + 1] as number);
    ctx.lineTo(vertices[c] as number, vertices[c + 1] as number);
    ctx.closePath();
  }
  ctx.fill('nonzero');
}

function tracePath(ctx: CanvasRenderingContext2D, d: readonly number[]): void {
  ctx.beginPath();
  for (let i = 0; i < d.length; ) {
    const op = d[i] as number;
    if (op === PATH_MOVE) {
      ctx.moveTo(d[i + 1] as number, d[i + 2] as number);
      i += 3;
    } else if (op === PATH_LINE) {
      ctx.lineTo(d[i + 1] as number, d[i + 2] as number);
      i += 3;
    } else if (op === PATH_CUBIC) {
      ctx.bezierCurveTo(d[i + 1] as number, d[i + 2] as number, d[i + 3] as number, d[i + 4] as number, d[i + 5] as number, d[i + 6] as number);
      i += 7;
    } else if (op === PATH_CLOSE) {
      ctx.closePath();
      i += 1;
    } else {
      return;
    }
  }
}

const SOLID: number[] = [];

function drawPathPart(ctx: CanvasRenderingContext2D, p: PathPart): void {
  tracePath(ctx, p.d);
  if (p.fill !== null) {
    ctx.fillStyle = p.fill;
    ctx.fill();
  }
  if (p.stroke !== null && p.width > 0) {
    ctx.strokeStyle = p.stroke;
    ctx.lineWidth = p.width;
    ctx.lineCap = p.cap;
    ctx.lineJoin = 'round';
    // a solid line is the context's default (`save` and `restore` keep it so): two calls and an array saved for each part
    if (p.dash.length > 0) {
      ctx.setLineDash(p.dash as number[]);
      ctx.stroke();
      ctx.setLineDash(SOLID);
    } else {
      ctx.stroke();
    }
  }
}

const sizeOf = (img: CanvasImageSource): { w: number; h: number } => {
  const i = img as { naturalWidth?: number; naturalHeight?: number; width?: number; height?: number };
  return { w: i.naturalWidth ?? i.width ?? 1, h: i.naturalHeight ?? i.height ?? 1 };
};

function drawImagePart(ctx: CanvasRenderingContext2D, p: ImagePart, images: ImageLookup): void {
  const img = images(p.asset);
  if (img === null) {
    // not decoded yet, or it cannot be: a grey box with a cross
    ctx.fillStyle = '#eceef2';
    ctx.fillRect(p.x, p.y, p.w, p.h);
    ctx.strokeStyle = '#b6bac4';
    ctx.lineWidth = Math.max(1, Math.min(p.w, p.h) / 60);
    ctx.strokeRect(p.x, p.y, p.w, p.h);
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(p.x + p.w, p.y + p.h);
    ctx.moveTo(p.x + p.w, p.y);
    ctx.lineTo(p.x, p.y + p.h);
    ctx.stroke();
    return;
  }
  const natural = sizeOf(img);
  const c = p.crop;
  if (c === null) ctx.drawImage(img, p.x, p.y, p.w, p.h);
  else ctx.drawImage(img, c.x * natural.w, c.y * natural.h, c.w * natural.w, c.h * natural.h, p.x, p.y, p.w, p.h);
}

function drawParts(ctx: CanvasRenderingContext2D, parts: readonly Part[], images: ImageLookup): void {
  for (const part of parts) {
    if (part.k === 'path') {
      drawPathPart(ctx, part);
    } else if (part.k === 'glyph') {
      ctx.font = cssFontFor(part.font, part.family, part.px);
      ctx.fillStyle = part.color;
      ctx.textBaseline = 'alphabetic';
      ctx.fillText(part.s, part.x, part.y);
    } else {
      drawImagePart(ctx, part, images);
    }
  }
}

/** Sets a frame's clip: the frame's rectangle, turned about its middle, in page units under the context's page transform. */
function clipTo(ctx: CanvasRenderingContext2D, c: ClipBox): void {
  ctx.translate(c.x, c.y);
  ctx.translate(c.px, c.py);
  ctx.rotate(c.rotation);
  ctx.translate(-c.px, -c.py);
  ctx.beginPath();
  ctx.rect(0, 0, c.w, c.h);
  ctx.clip();
}

function drawShape(ctx: CanvasRenderingContext2D, item: ShapeItem, scale: number, x0: number, y0: number, images: ImageLookup): void {
  ctx.save();
  // the page transform: page unit (x0, y0) is the context's origin
  ctx.setTransform(scale, 0, 0, scale, -x0 * scale, -y0 * scale);
  if (item.clip !== null) {
    clipTo(ctx, item.clip);
    ctx.setTransform(scale, 0, 0, scale, -x0 * scale, -y0 * scale);
  }
  ctx.globalAlpha = item.a;
  ctx.translate(item.x + item.px, item.y + item.py);
  ctx.rotate(item.rotation);
  ctx.translate(-item.px, -item.py);
  drawParts(ctx, item.parts, images);
  ctx.restore();
}

/**
 * Draws the items with Canvas 2D: page unit `(x0, y0)` is the top-left of the context and `scale` device pixels make
 * a page unit. Strokes are the union of their triangles; shapes are their vector parts, clipped to the frame that
 * holds them. The context's own transform is left as the identity.
 */
export function drawItems2D(ctx: CanvasRenderingContext2D, items: readonly DrawItem[], scale: number, x0: number, y0: number, images: ImageLookup = noImages): void {
  for (const item of items) {
    if (item.k === 'shape') {
      drawShape(ctx, item, scale, x0, y0, images);
      continue;
    }
    ctx.save();
    ctx.setTransform(scale, 0, 0, scale, (item.ox - x0) * scale, (item.oy - y0) * scale);
    if (item.rot !== 0) {
      ctx.translate(item.px, item.py);
      ctx.rotate(item.rot);
      ctx.translate(-item.px, -item.py);
    }
    ctx.globalAlpha = item.a;
    ctx.fillStyle = rgbCss(item.r, item.g, item.b);
    fillTriangles(ctx, item.outline.vertices, item.outline.indices, 0, item.outline.indices.length);
    ctx.restore();
  }
  ctx.globalAlpha = 1;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
}

/** `rgb(…)` of a colour whose channels are 0 to 1. */
export function rgbCss(r: number, g: number, b: number): string {
  // the last colour asked for is kept: a stroke asks for the same one every frame
  const last = lastRgb;
  if (last.r === r && last.g === g && last.b === b) return last.css;
  last.r = r;
  last.g = g;
  last.b = b;
  last.css = `rgb(${Math.round(r * 255)},${Math.round(g * 255)},${Math.round(b * 255)})`;
  return last.css;
}

const lastRgb = { r: Number.NaN, g: 0, b: 0, css: '' };

function tryContext(canvas: HTMLCanvasElement): CanvasRenderingContext2D | null {
  try {
    return canvas.getContext('2d', { alpha: true });
  } catch {
    return null;
  }
}

/** The tiles drawn with Canvas 2D: each picture is a canvas, and `compose` copies them to the board's own canvas. */
export class CanvasRaster implements TileRaster {
  readonly #canvas: HTMLCanvasElement;
  readonly #ctx: CanvasRenderingContext2D;
  #images: ImageLookup = noImages;
  #look: SheetLook = DEFAULT_SHEET_LOOK;

  setImages(lookup: ImageLookup): void {
    this.#images = lookup;
  }

  setSheetLook(look: SheetLook): void {
    this.#look = look;
  }

  private constructor(canvas: HTMLCanvasElement, ctx: CanvasRenderingContext2D) {
    this.#canvas = canvas;
    this.#ctx = ctx;
  }

  /** A raster on `canvas`, or `render_failed` when the browser gives no 2D context. */
  static open(canvas: HTMLCanvasElement): BoardResult<CanvasRaster> {
    const ctx = tryContext(canvas);
    if (ctx === null) return boardError('render_failed', 'This browser cannot draw the board.', { hint: 'Try a current browser.', detail: { backend: 'canvas2d' } });
    return ok(new CanvasRaster(canvas, ctx));
  }

  render(tile: Tile, content: TileContent): BoardResult<undefined> {
    let picture = tile.handle as HTMLCanvasElement | null;
    if (picture === null) {
      try {
        picture = document.createElement('canvas');
      } catch {
        return boardError('render_failed', 'A tile could not be made.', { detail: { backend: 'canvas2d' } });
      }
      picture.width = TILE_SIZE;
      picture.height = TILE_SIZE;
      tile.handle = picture;
    }
    const ctx = picture.getContext('2d');
    if (ctx === null) return boardError('render_failed', 'A tile could not be drawn.', { detail: { backend: 'canvas2d' } });
    const scale = Math.pow(2, tile.k);
    const box = tileBox(tile.k, tile.tx, tile.ty);
    const x0 = box.minX - TILE_GUTTER / scale;
    const y0 = box.minY - TILE_GUTTER / scale;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, TILE_SIZE, TILE_SIZE);
    if (content.background !== undefined || content.sheet !== undefined) {
      drawBackground2D(ctx, content.background ?? 'none', scale, x0, y0, TILE_SIZE, content.sheet, this.#look);
    }
    drawItems2D(ctx, content.items, scale, x0, y0, this.#images);
    if (content.sheet !== undefined && content.items.length > 0) {
      drawSheetMask2D(ctx, scale, x0, y0, TILE_SIZE, content.sheet, this.#look);
    }
    return DONE;
  }

  release(tile: Tile): void {
    tile.handle = null;
  }

  resize(_devW: number, _devH: number): BoardResult<undefined> {
    // the canvas has its own size; the painter sets it
    return DONE;
  }

  compose(tiles: readonly Tile[], camX: number, camY: number, zoom: number, dpr: number): BoardResult<undefined> {
    const ctx = this.#ctx;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, this.#canvas.width, this.#canvas.height);
    const pxPerUnit = zoom * dpr;
    for (const tile of tiles) {
      const picture = tile.handle as HTMLCanvasElement | null;
      if (picture === null) continue;
      const box = tileBox(tile.k, tile.tx, tile.ty);
      const dx0 = (box.minX - camX) * pxPerUnit;
      const dy0 = (box.minY - camY) * pxPerUnit;
      const size = (box.maxX - box.minX) * pxPerUnit;
      const x0 = Math.round(dx0);
      const y0 = Math.round(dy0);
      ctx.drawImage(picture, TILE_GUTTER, TILE_GUTTER, TILE_PX, TILE_PX, x0, y0, Math.round(dx0 + size) - x0, Math.round(dy0 + size) - y0);
    }
    return DONE;
  }

  dispose(): void {
    // nothing to free: the pictures are plain canvases
  }
}
