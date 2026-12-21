/**
 * A picture of a whole page (design 10, "Page pictures"): every shape on the page, fitted, on the page's paper, drawn the way
 * a tile is (`drawItems2D`, no live figure apps), as a PNG data URL. Any page, current or not: a page rail or a board
 * list shows one per page. Images that the board has not loaded yet are left out.
 */
import type { BoardCore } from '../core/board';
import type { BoardResult } from '../core/errors';
import { boardError, ok } from '../core/errors';
import { shapeBounds, unionBounds } from '../core/geometry';
import type { Bounds, ShapeRecord } from '../core/types';
import { sheetBoxOf, sheetSpecOf } from '../core/types';
import { DEFAULT_SHEET_LOOK, drawBackground2D, drawItems2D, drawSheetMask2D, sheetReach } from './painter-2d';
import type { ImageLookup, SheetLook } from './painter-2d';

export interface PictureOptions {
  /** The picture's width in pixels, 1 to 2048. */
  readonly width: number;
  /** The height in pixels, 1 to 2048; the page is fitted inside and centred on its paper. Default: the content's own shape. */
  readonly height?: number;
}

const MAX_SIDE = 2048;
/** Room around the content of an endless page, as a share of its larger side. */
const PAD_SHARE = 0.06;
const PAD_MIN = 16;
/** What an empty endless page shows: this much of the page from its origin. */
const EMPTY_AREA: Bounds = { minX: 0, minY: 0, maxX: 800, maxY: 600 };

const isHighlighter = (s: ShapeRecord): boolean => s.kind === 'ink' && (s.props as { nib?: unknown }).nib === 'highlighter';
/** The tiles' order: highlighters under the rest, then the order key, then the id. */
const byLayerAndOrder = (a: ShapeRecord, b: ShapeRecord): number => {
  const la = isHighlighter(a) ? 0 : 1;
  const lb = isHighlighter(b) ? 0 : 1;
  if (la !== lb) return la - lb;
  return a.index < b.index ? -1 : a.index > b.index ? 1 : a.id < b.id ? -1 : a.id > b.id ? 1 : 0;
};

const sideOk = (n: number | undefined): boolean => n === undefined || (Number.isFinite(n) && n >= 1 && n <= MAX_SIDE);

/** The page `pageId` as a PNG data URL. `bad_argument` for an unknown page or a wrong size; `render_failed` with no canvas. */
export function pagePicture(core: BoardCore, doc: Document | undefined, images: ImageLookup, pageId: string, options: PictureOptions, look: SheetLook = DEFAULT_SHEET_LOOK): BoardResult<string> {
  const page = core.pages.get(pageId);
  if (page === undefined) return boardError('bad_argument', `There is no page "${pageId}".`, { detail: { page: pageId } });
  if (!sideOk(options.width) || !sideOk(options.height)) return boardError('bad_argument', `A picture's width and height are 1 to ${MAX_SIDE} pixels.`, { detail: { field: 'width' } });
  if (doc === undefined) return boardError('render_failed', 'A picture needs a page to draw on (no document).', { detail: { backend: 'canvas2d' } });
  const shapes = [...core.store.shapesOn(pageId)].sort(byLayerAndOrder);
  let content: Bounds | undefined;
  for (const s of shapes) content = unionBounds(content, shapeBounds(s, core.store.kinds));
  const sheet = sheetSpecOf(page);
  let area: Bounds;
  if (sheet !== undefined) {
    // the sheets from the first to the last that holds something
    const pitch = sheet.height + sheet.gap;
    const last = content === undefined ? 0 : Math.max(0, Math.min(sheet.count - 1, Math.floor(content.maxY / pitch)));
    // with room round them for the sheets' shadow
    const reach = sheetReach(look);
    const first = sheetBoxOf(sheet, 0);
    area = { minX: first.minX - reach, minY: first.minY - reach, maxX: first.maxX + reach, maxY: sheetBoxOf(sheet, last).maxY + reach };
  } else if (content === undefined) {
    area = EMPTY_AREA;
  } else {
    const pad = Math.max(PAD_MIN, Math.max(content.maxX - content.minX, content.maxY - content.minY) * PAD_SHARE);
    area = { minX: content.minX - pad, minY: content.minY - pad, maxX: content.maxX + pad, maxY: content.maxY + pad };
  }
  const aw = Math.max(1, area.maxX - area.minX);
  const ah = Math.max(1, area.maxY - area.minY);
  const w = Math.round(options.width);
  const h = options.height !== undefined ? Math.round(options.height) : Math.max(1, Math.min(MAX_SIDE, Math.round((w * ah) / aw)));
  const scale = Math.min(w / aw, h / ah);
  // the area grown to the picture's shape about its middle, so the paper reaches every edge
  const x0 = (area.minX + area.maxX) / 2 - w / scale / 2;
  const y0 = (area.minY + area.maxY) / 2 - h / scale / 2;
  let canvas: HTMLCanvasElement;
  try {
    canvas = doc.createElement('canvas');
  } catch {
    return boardError('render_failed', 'A picture could not be made.', { detail: { backend: 'canvas2d' } });
  }
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (ctx === null) return boardError('render_failed', 'This browser cannot draw a picture of the board.', { detail: { backend: 'canvas2d' } });
  const size = Math.max(w, h);
  if (sheet === undefined) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, w, h);
  }
  drawBackground2D(ctx, page.background ?? 'none', scale, x0, y0, size, sheet, look);
  const items = [];
  for (const s of shapes) {
    const item = core.drawList.itemOf(s, scale);
    if (item !== undefined) items.push(item);
  }
  drawItems2D(ctx, items, scale, x0, y0, images);
  if (sheet !== undefined && items.length > 0) drawSheetMask2D(ctx, scale, x0, y0, size, sheet, look);
  try {
    return ok(canvas.toDataURL('image/png'));
  } catch {
    return boardError('render_failed', 'The picture could not be read back.', { detail: { backend: 'canvas2d' } });
  }
}
