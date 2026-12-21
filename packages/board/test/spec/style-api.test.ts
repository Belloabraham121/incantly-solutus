/**
 * The style API, page pictures and page changes (docs/features/board/design.md 10, "Style" and "Pages"): a host's own
 * style panel and page rail read and write through `Board`, and `ui.styleBar: false` leaves no built-in style bar.
 */
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { STYLE_PALETTE, createBoard, hatchPath, putNewShape } from '../../src/index';
import type { Board, BoardError, BoardOptions, BoardStyle, PageChange, ShapeRecord } from '../../src/index';
import { installCanvas2d } from './ink-helpers';
import type { FakeCanvas } from './ink-helpers';
import { must, stubSize } from './round4-helpers';

let fake: FakeCanvas;
let unsize: () => void;
let container: HTMLElement;
let boards: Board[];
let errors: BoardError[];

beforeEach(() => {
  fake = installCanvas2d();
  unsize = stubSize();
  container = document.createElement('div');
  document.body.append(container);
  boards = [];
  errors = [];
});
afterEach(() => {
  for (const b of boards) b.dispose();
  container.remove();
  unsize();
  fake.restore();
});

function mount(options: BoardOptions = {}): Board {
  const board = must(createBoard({ container, canvas2dOnly: true, onError: (e) => errors.push(e), ...options }));
  boards.push(board);
  return board;
}

function addRect(board: Board, props: Record<string, unknown> = {}, page = board.core.pages.current as string): ShapeRecord {
  let made: ShapeRecord | undefined;
  board.core.store.change('user', (tx) => {
    const r = putNewShape(tx, board.core.store, { kind: 'rect', page, x: 0, y: 0, props: { w: 100, h: 60, ...props } });
    if (r.ok) made = r.value;
  });
  if (made === undefined) throw new Error('could not add a rect');
  return board.core.store.get(made.id) as ShapeRecord;
}

describe('the style of a tool', () => {
  it('the pen has colour, width, pressure, opacity and nib; a box tool has fill and pattern; the eraser has none', () => {
    const board = mount();
    must(board.setTool('pen'));
    expect(board.style()).toMatchObject({ target: 'pen', fields: ['color', 'size', 'pressure', 'opacity', 'nib'], values: { pressure: true, nib: 'pen' } });
    expect(board.style('rect').fields).toEqual(['color', 'fill', 'fillStyle', 'size', 'opacity', 'dash', 'font']);
    expect(board.style('eraser').fields).toEqual([]);
    expect(board.palette).toBe(STYLE_PALETTE);
    expect(STYLE_PALETTE.fill[0]).toBe('none');
  });

  it('a write changes what the tool draws with and tells listeners; a wrong value is bad_argument', () => {
    const board = mount();
    const seen: BoardStyle[] = [];
    const stop = board.onStyle((s) => seen.push(s));
    must(board.setTool('pen'));
    must(board.setStyle('pressure', false));
    must(board.setStyle('color', '#dc2626'));
    expect(board.style().values).toMatchObject({ pressure: false, color: '#dc2626' });
    expect(seen.at(-1)?.values.color).toBe('#dc2626');
    const wrong = board.setStyle('color', 'red');
    expect(wrong.ok).toBe(false);
    expect(errors.map((e) => e.kind)).toContain('bad_argument');
    expect(board.setStyle('fillStyle', 'hatch').ok).toBe(false);
    stop();
  });

  it('a write with a selection styles the selected shapes as one undo step', () => {
    const board = mount();
    const a = addRect(board);
    const b = addRect(board);
    must(board.setTool('select'));
    board.core.selection.set([a.id, b.id]);
    expect(board.style().target).toBe('selection');
    must(board.setStyle('fillStyle', 'crosshatch'));
    must(board.setStyle('opacity', 0.5));
    const props = (id: string): ShapeRecord => board.core.store.get(id) as ShapeRecord;
    expect((props(a.id).props as { fillStyle: string }).fillStyle).toBe('crosshatch');
    expect(props(b.id).opacity).toBe(0.5);
    expect(board.style().values).toMatchObject({ fillStyle: 'crosshatch', opacity: 0.5 });
    board.core.history.undo();
    expect(props(b.id).opacity).toBe(1);
    expect((props(b.id).props as { fillStyle: string }).fillStyle).toBe('crosshatch');
  });

  it('ui.styleBar false leaves no built-in pen bar and no paper strip', () => {
    const board = mount({ ui: { styleBar: false } });
    must(board.setTool('pen'));
    must(board.setTool('select'));
    const root = board.element as HTMLElement;
    expect(root.querySelector('.ib-style')).toBeNull();
    expect(root.querySelector('.ib-penbar')).toBeNull();
  });
});

describe('hatch lines', () => {
  it('stay inside the polygon, in both directions for a cross-hatch', () => {
    const one = hatchPath([0, 0, 100, 0, 100, 100, 0, 100], 10, false);
    const both = hatchPath([0, 0, 100, 0, 100, 100, 0, 100], 10, true);
    expect(one.length).toBeGreaterThan(0);
    expect(both.length).toBeGreaterThan(one.length);
    for (let i = 0; i < both.length; i += 3) {
      expect(both[i + 1]).toBeGreaterThanOrEqual(-1e-6);
      expect(both[i + 1]).toBeLessThanOrEqual(100 + 1e-6);
      expect(both[i + 2]).toBeGreaterThanOrEqual(-1e-6);
      expect(both[i + 2]).toBeLessThanOrEqual(100 + 1e-6);
    }
  });
});

describe('pages', () => {
  it('a picture of a page that is not current, and bad_argument for one that is not there', () => {
    const board = mount();
    const first = board.core.pages.current as string;
    addRect(board);
    must(board.view?.addPage() ?? { ok: false, kind: 'internal', message: 'no view' });
    expect(board.core.pages.current).not.toBe(first);
    const shot = board.picture(first, { width: 160, height: 120 });
    expect(shot.ok).toBe(true);
    expect(board.picture('page:none', { width: 160 }).ok).toBe(false);
    expect(board.picture(first, { width: 0 }).ok).toBe(false);
  });

  it('tells a listener of a new page, a page change and a change on a page', () => {
    const board = mount();
    const changes: PageChange[] = [];
    const stop = board.onPages((c) => changes.push(c));
    const first = board.core.pages.current as string;
    addRect(board);
    must(board.view?.addPage() ?? { ok: false, kind: 'internal', message: 'no view' });
    expect(changes.map((c) => c.kind)).toEqual(expect.arrayContaining(['content', 'list', 'current']));
    expect(changes.find((c) => c.kind === 'content')?.pages).toEqual([first]);
    stop();
    addRect(board);
    const count = changes.length;
    addRect(board);
    expect(changes.length).toBe(count);
  });
});
