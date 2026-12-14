import { describe, expect, it } from 'vitest';
import { createHeadlessApp } from '../src/index';

describe('App.setValue', () => {
  it('updates a free Number in place without re-parsing and recomputes dependents', () => {
    const app = createHeadlessApp({ mode: 'graphing' });
    app.run('d = 0.3 in 0..2\ny1 = 2 * d');
    const res = app.setValue('d', 1.5, 'slider');
    expect(res.ok).toBe(true);
    if (res.ok) {
      expect(res.changed).toContain('d');
      expect(res.changed).toContain('y1');
    }
    expect(app.get('d')?.value).toBe(1.5);
    expect(app.get('y1')?.value).toBe(3);
    app.destroy();
  });

  it('updates a free Point in place and rejects invalid names or read-only figures', () => {
    const app = createHeadlessApp({ mode: 'graphing' });
    app.run('P = (1, 2)');
    const moved = app.setValue('P', { x: 4, y: -1 }, 'drag');
    expect(moved.ok).toBe(true);
    expect(app.get('P')?.value).toEqual({ x: 4, y: -1 });
    expect(app.setValue('missing', 1).ok).toBe(false);
    app.destroy();

    const ro = createHeadlessApp({ mode: 'graphing', readOnly: true });
    expect(ro.setValue('d', 1).ok).toBe(false);
    ro.destroy();
  });
});
