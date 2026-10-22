import { approach, clamp, clampFrameDt, MAX_FRAME_DT_MS, wrap } from '../math';

describe('wrap', () => {
  it('keeps values within [0, period) across positive and negative ranges', () => {
    expect(wrap(0, 100)).toBe(0);
    expect(wrap(42.5, 100)).toBe(42.5);
    expect(wrap(100, 100)).toBe(0);
    expect(wrap(250, 100)).toBe(50);
    expect(wrap(-10, 100)).toBe(90);
    expect(wrap(-250, 100)).toBe(50);
    expect(wrap(-100, 100)).toBe(0);
  });

  it('normalizes -0 and sub-ULP negative numbers without ever returning period', () => {
    expect(Object.is(wrap(-0, 100), 0)).toBe(true);
    const tinyNeg = -1e-16;
    const wrapped = wrap(tinyNeg, 300);
    expect(wrapped).toBeGreaterThanOrEqual(0);
    expect(wrapped).toBeLessThan(300);
  });

  it('handles degenerate periods and non-finite inputs safely', () => {
    expect(wrap(50, 0)).toBe(0);
    expect(wrap(50, -20)).toBe(0);
    expect(wrap(Number.NaN, 100)).toBe(0);
    expect(wrap(Number.POSITIVE_INFINITY, 100)).toBe(0);
    expect(wrap(10, Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe('clamp', () => {
  it('clamps to [min, max] and handles inverted bounds', () => {
    expect(clamp(5, 0, 10)).toBe(5);
    expect(clamp(-3, 0, 10)).toBe(0);
    expect(clamp(25, 0, 10)).toBe(10);
    expect(clamp(5, 10, 4)).toBe(10);
    expect(Object.is(clamp(-0, 0, 10), 0)).toBe(true);
  });
});

describe('approach', () => {
  it('is frame-rate independent before snapping', () => {
    const oneStep = approach(0, 100, 0.016, 0.2, 0.001);
    const mid = approach(0, 100, 0.008, 0.2, 0.001);
    const twoSteps = approach(mid, 100, 0.008, 0.2, 0.001);
    expect(twoSteps).toBeCloseTo(oneStep, 10);
  });

  it('snaps cleanly to target within snapEps', () => {
    expect(approach(99.97, 100, 0.016, 0.2, 0.05)).toBe(100);
    expect(Object.is(approach(-0.2, 0, 0.016, 0.2, 0.5), 0)).toBe(true);
  });
});

describe('clampFrameDt', () => {
  it('returns 0 on first frame (null) or non-positive dt and caps large hitches', () => {
    expect(clampFrameDt(null)).toBe(0);
    expect(clampFrameDt(undefined)).toBe(0);
    expect(clampFrameDt(0)).toBe(0);
    expect(clampFrameDt(-8)).toBe(0);
    expect(clampFrameDt(16.67)).toBeCloseTo(16.67);
    expect(clampFrameDt(2000)).toBe(MAX_FRAME_DT_MS);
    expect(clampFrameDt(2000, 32)).toBe(32);
  });
});
