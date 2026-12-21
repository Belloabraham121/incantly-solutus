/**
 * The style API (design 10, "Style"): what the chosen tool or the selection draws with, one field changed at a time, and a
 * listener told of every change. A host that hides the built-in style bar (`ui.styleBar: false`) builds its own panel on
 * this; the built-in bar is one more user of the same `ToolStyles`. DOM-free: a headless board has it too.
 */
import type { BoardCore } from './board';
import { styleShapes } from './edit';
import type { BoardError, BoardResult } from './errors';
import { boardError, ok } from './errors';
import type { Nib } from './ink/outline';
import type { StylePatch } from './kinds/def';
import { isColor, SIZE_MAX } from './kinds/props';
import { DASHES, FILL_STYLES, FONT_FAMILIES } from './paint';
import type { Dash, FillStyle, FontFamily } from './paint';
import type { ToolStyles } from './tools/def';
import type { ShapeRecord } from './types';

/** A style field, in the order a panel shows them. */
export type StyleField = 'color' | 'fill' | 'fillStyle' | 'size' | 'pressure' | 'opacity' | 'dash' | 'font' | 'nib';
export const STYLE_FIELDS: readonly StyleField[] = ['color', 'fill', 'fillStyle', 'size', 'pressure', 'opacity', 'dash', 'font', 'nib'];

/** The value each field takes. `fill` is a colour or `none`; `size` is a line width in page units; `opacity` is 0 to 1. */
export interface StyleValues {
  color: string;
  fill: string;
  fillStyle: FillStyle;
  size: number;
  pressure: boolean;
  opacity: number;
  dash: Dash;
  font: FontFamily;
  nib: PenNib;
}

export type PenNib = Exclude<Nib, 'highlighter'>;
export const PEN_NIBS: readonly PenNib[] = ['pen', 'marker', 'pencil'];

/** What a style is read from and written to: the pen, the highlighter, new shapes of a shape tool, the selection, or nothing. */
export type StyleTarget = 'pen' | 'highlighter' | 'shape' | 'selection' | 'none';

export interface BoardStyle {
  readonly target: StyleTarget;
  /** The tool the style is for. */
  readonly tool: string;
  /** The fields that make sense here, in `STYLE_FIELDS` order: a panel shows only these. Empty for `none`. */
  readonly fields: readonly StyleField[];
  /** The value of each field in `fields`: the first selected shape's for a selection. */
  readonly values: Readonly<Partial<StyleValues>>;
  /** For a selection: the fields whose value differs between the selected shapes. */
  readonly mixed: readonly StyleField[];
}

/** The choices the built-in style bar shows, so a host's panel shows the same ones. Widths are thin, medium, thick. */
export const STYLE_PALETTE = Object.freeze({
  stroke: Object.freeze(['#1f2430', '#dc2626', '#2563eb', '#16a34a', '#f59e0b', '#7c3aed']) as readonly string[],
  highlight: Object.freeze(['#ffd400', '#ff7aa8', '#5eead4', '#a3e635', '#93c5fd']) as readonly string[],
  /** `none` first. */
  fill: Object.freeze(['none', '#fecaca', '#bfdbfe', '#bbf7d0', '#fde68a', '#ddd6fe']) as readonly string[],
  fillStyles: FILL_STYLES,
  widths: Object.freeze({
    pen: Object.freeze([1.5, 3, 6]) as readonly number[],
    highlighter: Object.freeze([12, 18, 28]) as readonly number[],
    shape: Object.freeze([2, 4, 8]) as readonly number[],
  }),
  dashes: DASHES,
  fonts: FONT_FAMILIES,
  nibs: PEN_NIBS,
});
export type StylePalette = typeof STYLE_PALETTE;

type KindFields = Readonly<Partial<Record<StyleField, string | null>>>;
const BOX: KindFields = { color: 'stroke', fill: 'fill', fillStyle: 'fillStyle', size: 'size', opacity: null, dash: 'dash', font: 'font' };
/**
 * The fields each kind takes, with the prop each is read from: `null` is a field that is written but not read back from
 * the props (`opacity` is on the record; a text's size is made from the width step, so the step is not in its props).
 */
const KIND_FIELDS: Readonly<Record<string, KindFields>> = {
  rect: BOX,
  ellipse: BOX,
  triangle: BOX,
  diamond: BOX,
  star: BOX,
  line: { color: 'stroke', size: 'size', opacity: null, dash: 'dash' },
  arrow: { color: 'stroke', size: 'size', opacity: null, dash: 'dash' },
  ink: { color: 'color', size: 'size', opacity: null },
  text: { color: 'color', size: null, opacity: null, font: 'font' },
  sticky: { fill: 'color', size: null, opacity: null, font: 'font' },
  frame: { color: 'stroke', fill: 'fill', size: 'size', opacity: null },
};
/** A kind not in the table (a figure card, an image, a group) takes only opacity. */
const OTHER: KindFields = { opacity: null };
/** What a new shape of each shape tool is made with (`styledDefaults`): a sticky keeps its paper and a frame its white. */
const TOOL_FIELDS: Readonly<Record<string, readonly StyleField[]>> = {
  sticky: ['size', 'opacity', 'font'],
  frame: ['color', 'size', 'opacity'],
};
const PEN_FIELDS: readonly StyleField[] = ['color', 'size', 'pressure', 'opacity', 'nib'];
const HIGHLIGHTER_FIELDS: readonly StyleField[] = ['color', 'size', 'opacity'];

const inOrder = (fields: Iterable<StyleField>): StyleField[] => {
  const set = new Set(fields);
  return STYLE_FIELDS.filter((f) => set.has(f));
};

/** The target of a tool: ink tools their own style, shape tools the new-shape style, any other tool the selection when there is one. */
export function styleTargetOf(core: BoardCore, tool: string, shapeTools: ReadonlySet<string>): StyleTarget {
  if (tool === 'pen' || tool === 'highlighter') return tool;
  if (shapeTools.has(tool)) return 'shape';
  if (tool === 'eraser') return 'none';
  return core.selection.size > 0 ? 'selection' : 'none';
}

function selectedShapes(core: BoardCore): ShapeRecord[] {
  const out: ShapeRecord[] = [];
  for (const id of core.selection.ids) {
    const r = core.store.get(id);
    if (r !== undefined && r.id.startsWith('shape:')) out.push(r as ShapeRecord);
  }
  return out;
}

/** The value of `field` in a stored shape, or undefined when the kind does not keep it in a form the panel shows. */
function valueIn(s: ShapeRecord, field: StyleField): unknown {
  if (field === 'opacity') return s.opacity;
  const prop = (KIND_FIELDS[s.kind] ?? OTHER)[field];
  if (prop === undefined || prop === null) return undefined;
  const v = (s.props as Record<string, unknown>)[prop];
  // a box saved before patterns existed is solid
  return v === undefined && field === 'fillStyle' ? 'solid' : v;
}

/** The style of `tool`: its target, the fields that make sense, and their values. */
export function readStyle(core: BoardCore, styles: ToolStyles, tool: string, shapeTools: ReadonlySet<string>): BoardStyle {
  const target = styleTargetOf(core, tool, shapeTools);
  if (target === 'pen' || target === 'highlighter') {
    const st = styles[target];
    const values: Partial<StyleValues> = { color: st.color, size: st.size, opacity: st.opacity };
    if (target === 'pen') {
      values.pressure = st.pressure !== false;
      if (st.nib !== 'highlighter') values.nib = st.nib;
    }
    return { target, tool, fields: target === 'pen' ? PEN_FIELDS : HIGHLIGHTER_FIELDS, values, mixed: [] };
  }
  const sh = styles.shape;
  const all: StyleValues = {
    color: sh.color,
    fill: sh.fill,
    fillStyle: sh.fillStyle ?? 'solid',
    size: sh.size,
    pressure: true,
    opacity: sh.opacity ?? 1,
    dash: sh.dash,
    font: sh.font,
    nib: 'pen',
  };
  if (target === 'shape') {
    const fields = TOOL_FIELDS[tool] ?? inOrder(Object.keys(KIND_FIELDS[tool] ?? OTHER) as StyleField[]);
    const values: Partial<StyleValues> = {};
    for (const f of fields) (values as Record<string, unknown>)[f] = all[f];
    return { target, tool, fields, values, mixed: [] };
  }
  if (target === 'none') return { target, tool, fields: [], values: {}, mixed: [] };
  const shapes = selectedShapes(core);
  const fields = inOrder(shapes.flatMap((s) => Object.keys(KIND_FIELDS[s.kind] ?? OTHER) as StyleField[]));
  const values: Partial<StyleValues> = {};
  const mixed: StyleField[] = [];
  for (const f of fields) {
    let first: unknown;
    let differs = false;
    for (const s of shapes) {
      const v = valueIn(s, f);
      if (v === undefined) continue;
      if (first === undefined) first = v;
      else if (v !== first) differs = true;
    }
    // a field no selected shape keeps in its props (a text's size) shows what new shapes are made with
    (values as Record<string, unknown>)[f] = first ?? all[f];
    if (differs) mixed.push(f);
  }
  return { target, tool, fields, values, mixed };
}

const badValue = (field: StyleField, message: string): BoardError => boardError('bad_argument', message, { detail: { field } });

/** `value` checked for `field`, or the error that says why it is wrong. */
function checkValue(field: StyleField, value: unknown): BoardResult<StyleValues[StyleField]> {
  switch (field) {
    case 'color':
      return isColor(value) ? ok(value) : badValue(field, 'color must be #rgb, #rrggbb or #rrggbbaa.');
    case 'fill':
      return value === 'none' || isColor(value) ? ok(value) : badValue(field, 'fill must be a colour or "none".');
    case 'fillStyle':
      return typeof value === 'string' && (FILL_STYLES as readonly string[]).includes(value) ? ok(value as FillStyle) : badValue(field, `fillStyle must be one of ${FILL_STYLES.join(', ')}.`);
    case 'size':
      return typeof value === 'number' && Number.isFinite(value) && value >= 0.5 && value <= SIZE_MAX ? ok(value) : badValue(field, `size must be a number from 0.5 to ${SIZE_MAX}.`);
    case 'pressure':
      return typeof value === 'boolean' ? ok(value) : badValue(field, 'pressure must be true or false.');
    case 'opacity':
      return typeof value === 'number' && Number.isFinite(value) && value >= 0 && value <= 1 ? ok(value) : badValue(field, 'opacity must be a number from 0 to 1.');
    case 'dash':
      return typeof value === 'string' && (DASHES as readonly string[]).includes(value) ? ok(value as Dash) : badValue(field, `dash must be one of ${DASHES.join(', ')}.`);
    case 'font':
      return typeof value === 'string' && (FONT_FAMILIES as readonly string[]).includes(value) ? ok(value as FontFamily) : badValue(field, `font must be one of ${FONT_FAMILIES.join(', ')}.`);
    case 'nib':
      return typeof value === 'string' && (PEN_NIBS as readonly string[]).includes(value) ? ok(value as PenNib) : badValue(field, `nib must be one of ${PEN_NIBS.join(', ')}.`);
    default:
      return badValue(field, `"${String(field)}" is not a style field.`);
  }
}

/**
 * Sets one field for `tool`: the pen's or highlighter's style, the style new shapes are made with, or (for a selection)
 * that style and the selected shapes, as one undo step. `bad_argument` when the value is wrong or the field makes no
 * sense for the tool or the selection.
 */
export function writeStyle(core: BoardCore, styles: ToolStyles, tool: string, shapeTools: ReadonlySet<string>, field: StyleField, value: unknown): BoardResult<undefined> {
  const now = readStyle(core, styles, tool, shapeTools);
  if (!now.fields.includes(field)) return badValue(field, `${field} is not a style of ${now.target === 'selection' ? 'the selection' : `the ${tool} tool`}.`);
  const checked = checkValue(field, value);
  if (!checked.ok) return checked;
  const v = checked.value;
  if (now.target === 'pen' || now.target === 'highlighter') {
    styles[now.target] = { ...styles[now.target], [field]: v };
    return ok(undefined);
  }
  if (field === 'pressure' || field === 'nib') return badValue(field, `${field} is a style of the pen only.`);
  styles.shape = { ...styles.shape, [field]: v };
  if (now.target !== 'selection') return ok(undefined);
  const patch: StylePatch = { [field]: v };
  return styleShapes(core, core.selection.ids, patch);
}

/**
 * Tells listeners of every change of the style a panel shows: a tool switch, a selection change, a change of a selected
 * shape (an undo too), and a write through `changed()`. A listener that throws does not stop the others.
 */
export class StyleWatch {
  #listeners: readonly ((style: BoardStyle) => void)[] = [];
  readonly #read: () => BoardStyle;
  readonly #stops: readonly (() => void)[];

  /** `host` is the tool host: its tool switches are changes too (it has no way to stop listening, so `dispose` empties the list). */
  constructor(core: BoardCore, host: { onTool(listener: (id: string) => void): void }, read: () => BoardStyle) {
    this.#read = read;
    host.onTool(() => this.changed());
    this.#stops = [
      core.selection.on(() => this.changed()),
      core.store.on((diff) => {
        if (core.selection.size === 0) return;
        for (const u of diff.updated) {
          if (core.selection.ids.includes((u.after as { id: string }).id)) {
            this.changed();
            return;
          }
        }
      }),
    ];
  }

  /** Calls `fn` with the new style at each change; gives the function that stops it. */
  on(fn: (style: BoardStyle) => void): () => void {
    this.#listeners = [...this.#listeners, fn];
    return () => {
      this.#listeners = this.#listeners.filter((l) => l !== fn);
    };
  }

  /** The style changed: tells every listener. */
  changed(): void {
    if (this.#listeners.length === 0) return;
    const style = this.#read();
    for (const fn of this.#listeners) {
      try {
        fn(style);
      } catch {
        // a host's listener that throws does not stop the board
      }
    }
  }

  dispose(): void {
    for (const stop of this.#stops) stop();
    this.#listeners = [];
  }
}
