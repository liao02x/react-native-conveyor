export const MAX_FRAME_DT_MS = 64;

/**
 * Wraps `value` into the half-open interval `[0, period)`.
 * Safe for negative values, large multiples, `-0`, and sub-ULP rounding near `period`.
 */
export function wrap(value: number, period: number): number {
  'worklet';
  if (period <= 0 || !Number.isFinite(value) || !Number.isFinite(period)) {
    return 0;
  }
  const mod = ((value % period) + period) % period;
  return mod === 0 || mod >= period ? 0 : mod;
}

/**
 * Clamps `value` to `[min, max]`. Returns `min` if `max <= min`.
 */
export function clamp(value: number, min: number, max: number): number {
  'worklet';
  if (max <= min || value <= min) {
    return min === 0 ? 0 : min;
  }
  if (value >= max) {
    return max === 0 ? 0 : max;
  }
  return value === 0 ? 0 : value;
}

/**
 * Frame-rate-independent exponential smoothing from `current` toward `target`.
 * Snaps to `target` once within `snapEps` so steady state has zero drift.
 */
export function approach(
  current: number,
  target: number,
  dtSeconds: number,
  tauSeconds: number,
  snapEps: number,
): number {
  'worklet';
  if (dtSeconds <= 0) {
    return current;
  }
  if (tauSeconds <= 0) {
    return target === 0 ? 0 : target;
  }
  const diff = target - current;
  if (Math.abs(diff) <= snapEps) {
    return target === 0 ? 0 : target;
  }
  const next = current + diff * (1 - Math.exp(-dtSeconds / tauSeconds));
  if (Math.abs(target - next) <= snapEps) {
    return target === 0 ? 0 : target;
  }
  return next === 0 ? 0 : next;
}

/**
 * Normalizes `FrameInfo.timeSincePreviousFrame` (ms):
 * - `null` (first frame after activation) or `<= 0` -> `0`
 * - Clamped to `maxDtMs` so frame hitches or returning from background never jump.
 */
export function clampFrameDt(
  timeSincePreviousFrame: number | null | undefined,
  maxDtMs?: number,
): number {
  'worklet';
  if (
    timeSincePreviousFrame === null ||
    timeSincePreviousFrame === undefined ||
    timeSincePreviousFrame <= 0 ||
    !Number.isFinite(timeSincePreviousFrame)
  ) {
    return 0;
  }
  const limit = maxDtMs === undefined ? MAX_FRAME_DT_MS : maxDtMs;
  return timeSincePreviousFrame > limit ? limit : timeSincePreviousFrame;
}
