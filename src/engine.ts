import { approach, clamp, wrap } from './math';

export const MODE_AUTO = 0;
export const MODE_DRAGGING = 1;
export const MODE_IDLE = 2;
export type EngineMode = typeof MODE_AUTO | typeof MODE_DRAGGING | typeof MODE_IDLE;

export const EDGE_STOP = 0;
export const EDGE_REVERSE = 1;
export type EngineEdgeBehavior = typeof EDGE_STOP | typeof EDGE_REVERSE;

export const COUNTDOWN_FROM_RELEASE = 0;
export const COUNTDOWN_FROM_SETTLE = 1;
export type EngineCountdownOrigin = typeof COUNTDOWN_FROM_RELEASE | typeof COUNTDOWN_FROM_SETTLE;

/** Exponential time constant (s) for velocity ramp-up on resume / speed / direction change. */
export const RAMP_TAU = 0.15;
/** Exponential time constant (s) for momentum decay during idle coasting. */
export const FRICTION_TAU = 0.25;
/** Velocity magnitude (px/s) below which momentum is treated as settled and snapped to 0. */
export const SETTLE_EPS = 0.5;
/** Velocity tolerance (px/s) at which AUTO velocity snaps to exact target speed. */
export const VELOCITY_SNAP_EPS = 0.05;

export interface EngineState {
  offset: number;
  velocity: number;
  mode: EngineMode;
  idleElapsed: number;
  runDir: 1 | -1;
}

export interface EngineConfig {
  cycleWidth: number;
  maxOffset: number;
  speed: number;
  autoPlay: boolean;
  loop: boolean;
  edgeBehavior: EngineEdgeBehavior;
  resumeAfter: number;
  resumeCountdownFrom: EngineCountdownOrigin;
}

function advancePosition(state: EngineState, dtSeconds: number, config: EngineConfig): void {
  'worklet';
  if (dtSeconds <= 0 || state.velocity === 0) {
    return;
  }
  const rawNext = state.offset + state.velocity * dtSeconds;
  if (config.loop) {
    state.offset = wrap(rawNext, config.cycleWidth);
    return;
  }

  const clamped = clamp(rawNext, 0, config.maxOffset);
  if (clamped !== rawNext) {
    state.velocity = 0;
    if (
      state.mode === MODE_AUTO &&
      config.edgeBehavior === EDGE_REVERSE &&
      config.maxOffset > 0
    ) {
      if (
        (clamped <= 0 && state.runDir < 0) ||
        (clamped >= config.maxOffset && state.runDir > 0)
      ) {
        state.runDir = state.runDir === 1 ? -1 : 1;
      }
    }
  }
  state.offset = clamped;
}

function stepAuto(state: EngineState, dtSeconds: number, config: EngineConfig): void {
  'worklet';
  if (dtSeconds <= 0) {
    return;
  }
  const canMove = config.autoPlay && (config.loop || config.maxOffset > 0);
  const safeSpeed = config.speed > 0 ? config.speed : 0;
  const target = canMove ? safeSpeed * state.runDir : 0;
  const tau = canMove ? RAMP_TAU : FRICTION_TAU;
  const eps = canMove ? VELOCITY_SNAP_EPS : SETTLE_EPS;
  state.velocity = approach(state.velocity, target, dtSeconds, tau, eps);
  advancePosition(state, dtSeconds, config);
}

/**
 * Advances the conveyor engine by `dtMs` milliseconds on the UI thread.
 * Mutates `state` in place to avoid per-frame object allocations inside worklets.
 */
export function stepEngine(state: EngineState, dtMs: number, config: EngineConfig): void {
  'worklet';
  if (dtMs <= 0 || config.cycleWidth <= 0 || state.mode === MODE_DRAGGING) {
    return;
  }

  if (state.mode === MODE_AUTO) {
    stepAuto(state, dtMs / 1000, config);
    return;
  }

  // MODE_IDLE: decay any fling momentum and advance the resume countdown.
  const safeResumeAfter = config.resumeAfter > 0 ? config.resumeAfter : 0;

  if (
    config.resumeCountdownFrom === COUNTDOWN_FROM_SETTLE &&
    Math.abs(state.velocity) >= SETTLE_EPS
  ) {
    const dtSeconds = dtMs / 1000;
    state.velocity = approach(state.velocity, 0, dtSeconds, FRICTION_TAU, SETTLE_EPS);
    advancePosition(state, dtSeconds, config);
    if (state.velocity !== 0 || safeResumeAfter > 0) {
      return;
    }
  }

  // Counting is active (either 'release', or velocity has already settled to 0).
  state.velocity =
    Math.abs(state.velocity) < SETTLE_EPS ? 0 : state.velocity;

  const remainingIdleMs = Math.max(0, safeResumeAfter - state.idleElapsed);
  if (dtMs < remainingIdleMs) {
    const dtSeconds = dtMs / 1000;
    if (state.velocity !== 0) {
      state.velocity = approach(state.velocity, 0, dtSeconds, FRICTION_TAU, SETTLE_EPS);
      advancePosition(state, dtSeconds, config);
    }
    state.idleElapsed += dtMs;
    return;
  }

  // Idle period finishes during (or at the end of) this frame.
  if (remainingIdleMs > 0 && state.velocity !== 0) {
    const idleDtSeconds = remainingIdleMs / 1000;
    state.velocity = approach(state.velocity, 0, idleDtSeconds, FRICTION_TAU, SETTLE_EPS);
    advancePosition(state, idleDtSeconds, config);
  }

  state.idleElapsed += dtMs;
  state.mode = MODE_AUTO;

  const autoDtMs = dtMs - remainingIdleMs;
  if (autoDtMs > 0) {
    stepAuto(state, autoDtMs / 1000, config);
  }
}

/**
 * Transitions engine state on pointer/touch down (`onBegin`).
 * Immediately pauses automatic scrolling and resets any active idle countdown.
 */
export function beginDrag(state: EngineState): void {
  'worklet';
  state.mode = MODE_DRAGGING;
  state.velocity = 0;
  state.idleElapsed = 0;
}

/**
 * Applies an incremental horizontal pan delta (`changeX` in px) to `state.offset`.
 * Dragging finger left (`changeX < 0`) increases `offset`; dragging right (`changeX > 0`) decreases it.
 */
export function updateDrag(
  state: EngineState,
  changeX: number,
  cycleWidth: number,
  loop: boolean,
  maxOffset: number,
): void {
  'worklet';
  if (cycleWidth <= 0 || changeX === 0) {
    return;
  }
  const rawNext = state.offset - changeX;
  state.offset = loop ? wrap(rawNext, cycleWidth) : clamp(rawNext, 0, maxOffset);
}

/**
 * Transitions engine state on gesture completion/cancellation (`onFinalize`).
 * Enters `MODE_IDLE` with optional fling velocity (`-velocityX * momentum`) and starts/resets idle timer.
 */
export function endDrag(state: EngineState, releaseVelocity: number): void {
  'worklet';
  state.mode = MODE_IDLE;
  state.idleElapsed = 0;
  state.velocity = Number.isFinite(releaseVelocity) && releaseVelocity !== 0 ? releaseVelocity : 0;
}

/**
 * Re-normalizes `offset` when `cycleWidth` or `loop` / `maxOffset` changes (viewport resize or data update).
 */
export function rewrapOffset(
  offset: number,
  cycleWidth: number,
  loop: boolean,
  maxOffset: number,
): number {
  'worklet';
  if (cycleWidth <= 0) {
    return 0;
  }
  return loop ? wrap(offset, cycleWidth) : clamp(offset, 0, maxOffset);
}
