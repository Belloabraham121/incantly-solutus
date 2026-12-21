/**
 * The sheet look (docs/features/board/design.md 10, "Sheet look"; .kiro/specs/board-sheet-look): A4 and Letter sheets sit
 * on a desk the same white as the sheet, with a soft shadow and a hairline edge and no "Page N" label, all read from
 * `--ib-sheet-*` theme variables; tiles draw the shadow of every sheet within its reach, and page pictures look the same.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { DEFAULT_SHEET_LOOK, THEMES, createBoard, sheetLookOf } from '../../src/index';
import type { Board, BoardOptions } from '../../src/index';
import { must, stubSize } from './round4-helpers';

interface Calls {
  /** Every value given to `fillStyle`, in order. */
  readonly fills: string[];
  /** Every value given to `strokeStyle`, in order. */
  readonly strokes: string[];
  /** The text of every `fillText`. */
  readonly texts: string[];
  /** How many gradients were made. */
  gradients: number;
}

/** A Canvas 2D stand-in that keeps the colours, texts and gradients the sheets are drawn with. */
function recordCanvas(): { calls: Calls; restore(): void; clear(): void } {
  const calls: Calls = { fills: [], strokes: [], texts: [], gradients: 0 };
  const gradient = { addColorStop: (): undefined => undefined };
  const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockImplementation(((type: string) => {
    if (type !== '2d') return null;
    return new Proxy(
      {},
      {
        get: (_t, name) => {
          if (typeof name !== 'string') return undefined;
          return (...args: unknown[]): unknown => {
            if (name === 'fillText') calls.texts.push(String(args[0]));
            if (name === 'createLinearGradient' || name === 'createRadialGradient') {
              calls.gradients++;
              return gradient;
            }
            if (name === 'measureText') return { width: 10 };
            return undefined;
          };
        },
        set: (_t, name, value) => {
          if (name === 'fillStyle' && typeof value === 'string') calls.fills.push(value);
          if (name === 'strokeStyle' && typeof value === 'string') calls.strokes.push(value);
          return true;
        },
      },
    );
  }) as unknown as HTMLCanvasElement['getContext']);
  return {
    calls,
    restore: () => spy.mockRestore(),
    clear: () => {
      calls.fills.length = 0;
      calls.strokes.length = 0;
      calls.texts.length = 0;
      calls.gradients = 0;
    },
  };
}

let rec: ReturnType<typeof recordCanvas>;
let unsize: () => void;
let container: HTMLElement;
let boards: Board[];
let now = 0;

beforeEach(() => {
  rec = recordCanvas();
  unsize = stubSize(1024, 768);
  container = document.createElement('div');
  document.body.append(container);
  boards = [];
  now = 0;
});
afterEach(() => {
  for (const b of boards) b.dispose();
  container.remove();
  unsize();
  rec.restore();
});

function mount(options: BoardOptions = {}): Board {
  const board = must(createBoard({ container, canvas2dOnly: true, ...options }));
  boards.push(board);
  return board;
}

/** Turns the current page into A4 sheets and draws the frames the board needs until every tile is drawn. */
function drawA4(board: Board): void {
  must(board.view?.setLayout('a4') ?? { ok: false, kind: 'internal', message: 'no view' });
  rec.clear();
  for (let i = 0; i < 10; i++) {
    now += 20;
    board.view?.render(now);
  }
}

describe('the default sheet look', () => {
  it('is a white desk, a soft shadow, a hairline edge and no label', () => {
    expect(DEFAULT_SHEET_LOOK.fill).toBe('#ffffff');
    expect(DEFAULT_SHEET_LOOK.backdrop).toBe(DEFAULT_SHEET_LOOK.fill);
    expect(DEFAULT_SHEET_LOOK.shadow).toMatchObject({ x: 0, y: 2, blur: 12 });
    expect(DEFAULT_SHEET_LOOK.edge).not.toBeNull();
    expect(DEFAULT_SHEET_LOOK.label).toBeNull();
  });

  it('every built-in theme names the five sheet variables, and reading them gives the default', () => {
    for (const vars of Object.values(THEMES)) {
      for (const name of ['fill', 'backdrop', 'shadow', 'edge', 'label']) expect(vars[`--ib-sheet-${name}`], name).toBeTypeOf('string');
    }
    const light = sheetLookOf(THEMES.light);
    expect(light.fill).toBe('#ffffff');
    expect(light.backdrop).toBe('#ffffff');
    expect(light.shadow).toMatchObject({ x: 0, y: 2, blur: 12 });
    expect(light.label).toBeNull();
  });

  it('the shadow fades from its own colour to clear', () => {
    const ramp = DEFAULT_SHEET_LOOK.shadow?.ramp ?? [];
    expect(ramp.length).toBeGreaterThan(2);
    expect(ramp[0]).toBe('rgba(0,0,0,0.08)');
    expect(ramp[ramp.length - 1]).toBe('rgba(0,0,0,0)');
  });
});

describe('a host sets the look through the theme', () => {
  it('reads none, a colour and a shadow; a value it cannot read keeps the default', () => {
    const look = sheetLookOf({ '--ib-sheet-shadow': 'none', '--ib-sheet-edge': 'none', '--ib-sheet-label': '#888888', '--ib-sheet-backdrop': '#f3f4f6' });
    expect(look.shadow).toBeNull();
    expect(look.edge).toBeNull();
    expect(look.label).toBe('#888888');
    expect(look.backdrop).toBe('#f3f4f6');
    const custom = sheetLookOf({ '--ib-sheet-shadow': '1px 4px 20px #0000ff80' });
    expect(custom.shadow).toMatchObject({ x: 1, y: 4, blur: 20 });
    expect(custom.shadow?.ramp[0]).toBe(`rgba(0,0,255,${Math.round((128 / 255) * 10000) / 10000})`);
    const bad = sheetLookOf({ '--ib-sheet-shadow': 'soft please', '--ib-sheet-fill': '' });
    expect(bad.shadow).toBe(DEFAULT_SHEET_LOOK.shadow);
    expect(bad.fill).toBe(DEFAULT_SHEET_LOOK.fill);
  });

  it('a theme option reaches the board element, its CSS backdrop and the tiles', () => {
    const board = mount({ theme: { vars: { 'sheet-backdrop': '#f3f4f6', 'sheet-label': '#888888' } } });
    expect(board.element?.style.getPropertyValue('--ib-sheet-backdrop')).toBe('#f3f4f6');
    drawA4(board);
    expect(rec.calls.fills).toContain('#f3f4f6');
    expect(rec.calls.texts).toContain('Page 1');
  });
});

describe('the board draws A4 sheets in the look', () => {
  it('the desk is the sheet white, the sheet has a shadow and an edge, and there is no label and no grey', () => {
    const board = mount();
    expect(board.element?.style.getPropertyValue('--ib-sheet-backdrop')).toBe('#ffffff');
    drawA4(board);
    expect(rec.calls.fills.length).toBeGreaterThan(0);
    expect(rec.calls.fills).not.toContain('#e9ecf1');
    expect(rec.calls.gradients).toBeGreaterThan(0);
    expect(rec.calls.strokes).toContain(DEFAULT_SHEET_LOOK.edge);
    expect(rec.calls.texts.filter((t) => t.startsWith('Page '))).toEqual([]);
  });

  it('with the shadow and the edge off, no gradient and no edge are drawn', () => {
    const board = mount({ theme: { vars: { 'sheet-shadow': 'none', 'sheet-edge': 'none' } } });
    drawA4(board);
    expect(rec.calls.gradients).toBe(0);
    expect(rec.calls.strokes).not.toContain(DEFAULT_SHEET_LOOK.edge);
  });
});

describe('page pictures use the look', () => {
  it('an A4 page picture has the shadow and no label', () => {
    const board = mount();
    must(board.view?.setLayout('a4') ?? { ok: false, kind: 'internal', message: 'no view' });
    rec.clear();
    const shot = board.picture(board.core.pages.current as string, { width: 200 });
    expect(shot.ok).toBe(true);
    expect(rec.calls.gradients).toBeGreaterThan(0);
    expect(rec.calls.fills).toContain('#ffffff');
    expect(rec.calls.texts).toEqual([]);
  });
});
