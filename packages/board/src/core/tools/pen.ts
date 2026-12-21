/**
 * The pen and the highlighter (design 6.4). One tool over two styles: the stroke grows in the live stroke's own buffer,
 * and one fresh record is stored when the pen comes up (one undo step). The tool's state is the live stroke's
 * (`LIVE_MACHINE`, B7). The pen's nibs are `pen`, `marker` and `pencil`; a marker and the highlighter use tilt.
 */
import type { Camera } from '../camera';
import { fixStrokes } from '../fix';
import { HoldWatch } from '../ink/hold';
import { NIB_SPECS } from '../ink/outline';
import type { Device, InputSample, Phase } from '../input';
import { insetSheetBox, sheetAt, sheetSpecOf } from '../types';
import type { Bounds } from '../types';
import type { ToolContext, ToolDef, ToolHandlers } from './def';

/** Reused clamped sample record; `phase` uses a getter so `#step` is not treated as an ad-hoc state field. */
class ClampedSample implements InputSample {
  pointer = 0;
  device: Device = 'pen';
  x = 0;
  y = 0;
  pressure = Number.NaN;
  tiltX = 0;
  tiltY = 0;
  twist = 0;
  buttons = 0;
  time = 0;
  predicted = false;
  modifiers = 0;
  #step: Phase = 'move';

  get phase(): Phase {
    return this.#step;
  }

  setPhase(next: Phase): void {
    this.#step = next;
  }
}

class InkTool implements ToolHandlers {
  readonly #ctx: ToolContext;
  readonly #which: 'pen' | 'highlighter';
  /** Watches the pen for the hold that fixes a rough shape (B23); the highlighter never starts it. */
  readonly #hold = new HoldWatch((e) => this.#ctx.core.store.sink(e));
  /** Active sheet bounds when drawing on an A4/Letter page, or null on an infinite whiteboard. */
  #sheetBox: Bounds | null = null;
  readonly #clamped = new ClampedSample();

  constructor(ctx: ToolContext, which: 'pen' | 'highlighter') {
    this.#ctx = ctx;
    this.#which = which;
  }

  get state(): string {
    return this.#ctx.core.live.state;
  }

  #clampSample(s: InputSample, camera: Camera): InputSample {
    const box = this.#sheetBox;
    // with pressure off the pen gets full pressure at every sample, so the stroke has one width (no speed thinning either)
    const flat = this.#which === 'pen' && this.#ctx.styles.pen.pressure === false;
    if (box === null && !flat) return s;
    let cx = s.x;
    let cy = s.y;
    if (box !== null) {
      const minS = camera.toScreen(box.minX, box.minY);
      const maxS = camera.toScreen(box.maxX, box.maxY);
      cx = Math.min(maxS.x, Math.max(minS.x, s.x));
      cy = Math.min(maxS.y, Math.max(minS.y, s.y));
    }
    if (cx === s.x && cy === s.y && !flat) return s;
    const c = this.#clamped;
    c.pointer = s.pointer;
    c.device = s.device;
    c.setPhase(s.phase);
    c.x = cx;
    c.y = cy;
    c.pressure = flat ? 1 : s.pressure;
    c.tiltX = s.tiltX;
    c.tiltY = s.tiltY;
    c.twist = s.twist;
    c.buttons = s.buttons;
    c.time = s.time;
    c.predicted = s.predicted;
    c.modifiers = s.modifiers ?? 0;
    return c;
  }

  onDown(s: InputSample): void {
    const camera = this.#ctx.camera();
    const page = this.#ctx.core.pages.current;
    if (camera === undefined || page === null) return;
    const style = this.#ctx.styles[this.#which];
    const spec = sheetSpecOf(this.#ctx.core.pages.get(page));
    if (spec !== undefined) {
      const p = camera.toPage(s.x, s.y);
      const hit = sheetAt(spec, p.x, p.y);
      if (hit === undefined) {
        this.#sheetBox = null;
        return;
      }
      this.#sheetBox = insetSheetBox(hit, Math.max(1, style.size * 0.5));
    } else {
      this.#sheetBox = null;
    }
    const sample = this.#clampSample(s, camera);
    // a new stroke drops a selection, as a click on the board does
    this.#ctx.core.selection.clear();
    if (this.#ctx.core.live.begin(sample, camera, page, { ...style }, NIB_SPECS[style.nib].tilt)) {
      if (this.#which === 'pen' && this.#ctx.styles.fixHold !== false) this.#hold.begin(sample.x, sample.y, sample.time);
      this.#ctx.requestFrame();
    }
  }

  onMove(s: InputSample): void {
    const camera = this.#ctx.camera();
    if (camera === undefined || this.#ctx.core.live.state !== 'drawing') return;
    const sample = this.#clampSample(s, camera);
    if (sample.predicted) this.#ctx.core.live.predict(sample);
    else {
      this.#ctx.core.live.add(sample, camera);
      this.#hold.move(sample);
    }
    this.#ctx.requestFrame();
  }

  /** Each frame: when the pen has been still for 500 ms the stroke is stored and fixed; true while the hold is being watched. */
  tick(now: number): boolean {
    if (!this.#hold.watching) return false;
    if (!this.#hold.due(now)) return true;
    const live = this.#ctx.core.live;
    if (live.state !== 'drawing' || !this.#hold.fire()) return false;
    this.#sheetBox = null;
    const done = live.end(this.#ctx.core.store);
    if (done.ok && done.value !== undefined) {
      this.#ctx.strokeEnded();
      // the stroke is its own undo step; the fix is the next one, so undo gives the ink back
      this.#ctx.core.history.seal();
      const fixed = fixStrokes(this.#ctx.core, [done.value.id]);
      if (fixed.ok && fixed.value.length > 0) this.#ctx.core.selection.set(fixed.value);
    } else {
      this.#ctx.strokeDropped();
    }
    this.#ctx.requestFrame();
    return false;
  }

  onPredicted(s: InputSample): void {
    if (this.#ctx.core.live.state !== 'drawing') return;
    const camera = this.#ctx.camera();
    const sample = camera === undefined ? s : this.#clampSample(s, camera);
    this.#ctx.core.live.predict(sample);
  }

  onUp(s: InputSample): void {
    this.#hold.end();
    const live = this.#ctx.core.live;
    if (live.state !== 'drawing') {
      this.#sheetBox = null;
      return;
    }
    const camera = this.#ctx.camera();
    if (camera !== undefined) live.add(this.#clampSample(s, camera), camera);
    this.#sheetBox = null;
    const done = live.end(this.#ctx.core.store);
    if (done.ok && done.value !== undefined) this.#ctx.strokeEnded();
    else this.#ctx.strokeDropped();
    this.#ctx.requestFrame();
  }

  onCancel(): void {
    this.#hold.cancel();
    this.#sheetBox = null;
    const live = this.#ctx.core.live;
    if (live.state !== 'drawing') return;
    live.cancel();
    this.#ctx.strokeDropped();
    this.#ctx.requestFrame();
  }
}

export const penTool: ToolDef = {
  id: 'pen',
  label: 'Pen',
  key: 'p',
  create: (ctx) => new InkTool(ctx, 'pen'),
};

export const highlighterTool: ToolDef = {
  id: 'highlighter',
  label: 'Highlighter',
  key: 'shift+p',
  create: (ctx) => new InkTool(ctx, 'highlighter'),
};
