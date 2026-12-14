import { describe, expect, it } from 'vitest';
import { createHeadlessApp } from '../src/index';

describe('clock.setLoop', () => {
  it('enables continuous looping over the @clock range and disables it on false/null', () => {
    const app = createHeadlessApp({
      mode: 'graphing',
      script: '@clock 0..4\nP = (cos(t), sin(t))',
    });

    expect(app.clock.setLoop(true)).toBeUndefined();
    app.clock.seek(3.5);
    expect(app.clock.t).toBeCloseTo(3.5, 4);

    // Custom loop sub-range
    expect(app.clock.setLoop({ from: 1, to: 3 })).toBeUndefined();
    // Invalid loop returns ApiError
    const bad = app.clock.setLoop({ from: 3, to: 1 });
    expect(bad?.ok).toBe(false);

    // Clear loop
    expect(app.clock.setLoop(false)).toBeUndefined();
    expect(app.clock.setLoop(null)).toBeUndefined();
    app.destroy();
  });
});
