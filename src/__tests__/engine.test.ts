import {
  beginDrag,
  COUNTDOWN_FROM_RELEASE,
  COUNTDOWN_FROM_SETTLE,
  EDGE_REVERSE,
  EDGE_STOP,
  endDrag,
  MODE_AUTO,
  MODE_DRAGGING,
  MODE_IDLE,
  rewrapOffset,
  SETTLE_EPS,
  stepEngine,
  updateDrag,
  type EngineConfig,
  type EngineState,
} from '../engine';
import { wrap } from '../math';

function makeConfig(overrides: Partial<EngineConfig> = {}): EngineConfig {
  return {
    cycleWidth: 400,
    maxOffset: 200,
    speed: 60,
    autoPlay: true,
    loop: true,
    edgeBehavior: EDGE_STOP,
    resumeAfter: 2000,
    resumeCountdownFrom: COUNTDOWN_FROM_RELEASE,
    ...overrides,
  };
}

function makeState(overrides: Partial<EngineState> = {}): EngineState {
  return {
    offset: 0,
    velocity: 60,
    mode: MODE_AUTO,
    idleElapsed: 0,
    runDir: 1,
    ...overrides,
  };
}

describe('stepEngine — continuous scrolling & seamless loop boundary', () => {
  it.each([
    { direction: 'left', runDir: 1 as const },
    { direction: 'right', runDir: -1 as const },
  ])(
    'advances visual position by exact v*dt across 10,000 frames ($direction) with no jump at wrap boundaries',
    ({ runDir }) => {
      const cycleWidth = 317.5; // non-integer period to stress floating-point wrap
      const speed = 55;
      const dtMs = 16;
      const expectedStep = (speed * dtMs) / 1000;
      const config = makeConfig({ cycleWidth, speed });
      const state = makeState({ velocity: speed * runDir, runDir, offset: 12.25 });

      let wrapCount = 0;
      for (let i = 0; i < 10_000; i++) {
        const prev = state.offset;
        stepEngine(state, dtMs, config);

        expect(state.offset).toBeGreaterThanOrEqual(0);
        expect(state.offset).toBeLessThan(cycleWidth);

        if (runDir === 1 && state.offset < prev) wrapCount++;
        if (runDir === -1 && state.offset > prev) wrapCount++;

        const modularAdvance =
          runDir === 1
            ? wrap(state.offset - prev, cycleWidth)
            : wrap(prev - state.offset, cycleWidth);
        expect(modularAdvance).toBeCloseTo(expectedStep, 9);
      }
      expect(wrapCount).toBeGreaterThan(20);
    },
  );

  it('preserves scroll offset when speed changes dynamically', () => {
    const state = makeState({ offset: 123.4, velocity: 40 });

    // Change speed from 40 -> 120 without resetting state.offset
    const fasterConfig = makeConfig({ speed: 120 });
    stepEngine(state, 16, fasterConfig);

    // Offset advances smoothly forward from 123.4 rather than jumping or resetting to 0
    expect(state.offset).toBeGreaterThan(123.4);
    expect(state.offset).toBeLessThan(123.4 + (120 * 16) / 1000 + 0.01);
  });
});

describe('drag lifecycle & idle resumption', () => {
  it('pauses immediately on beginDrag, preserves offset during drag, and wraps manual drags cleanly', () => {
    const config = makeConfig({ cycleWidth: 300, speed: 50 });
    const state = makeState({ offset: 280, velocity: 50 });

    beginDrag(state);
    expect(state.mode).toBe(MODE_DRAGGING);
    expect(state.velocity).toBe(0);

    // Frame ticks while dragging never touch offset
    for (let i = 0; i < 60; i++) {
      stepEngine(state, 16, config);
    }
    expect(state.offset).toBe(280);

    // Drag finger left by 50px -> offset 280 + 50 = 330 -> wraps seamlessly to 30
    updateDrag(state, -50, config.cycleWidth, true, 0);
    expect(state.offset).toBeCloseTo(30);

    // Drag finger right by 45px -> offset 30 - 45 = -15 -> wraps seamlessly to 285
    updateDrag(state, 45, config.cycleWidth, true, 0);
    expect(state.offset).toBeCloseTo(285);
  });

  it('waits the configured idle period after release before resuming automatic scrolling', () => {
    const config = makeConfig({ resumeAfter: 2000, speed: 40 });
    const state = makeState({ offset: 150, velocity: 40 });

    beginDrag(state);
    endDrag(state, 0); // default momentum = 0 -> velocity = 0
    expect(state.mode).toBe(MODE_IDLE);

    // 124 * 16ms = 1984ms < 2000ms -> still IDLE, offset completely unchanged
    for (let i = 0; i < 124; i++) {
      stepEngine(state, 16, config);
    }
    expect(state.mode).toBe(MODE_IDLE);
    expect(state.offset).toBe(150);

    // 125th frame reaches 2000ms -> transitions to AUTO
    stepEngine(state, 16, config);
    expect(state.mode).toBe(MODE_AUTO);
    expect(state.offset).toBe(150);

    // Next frame advances smoothly in AUTO
    stepEngine(state, 16, config);
    expect(state.offset).toBeGreaterThan(150);
  });

  it('resets the idle countdown on repeated interactions', () => {
    const config = makeConfig({ resumeAfter: 2000, speed: 40 });
    const state = makeState({ offset: 90, velocity: 40 });

    beginDrag(state);
    endDrag(state, 0);

    // Advance 1500ms into idle
    stepEngine(state, 1500, config);
    expect(state.mode).toBe(MODE_IDLE);
    expect(state.idleElapsed).toBe(1500);

    // User touches again and releases -> countdown resets to 0
    beginDrag(state);
    expect(state.idleElapsed).toBe(0);
    endDrag(state, 0);
    expect(state.idleElapsed).toBe(0);

    // Another 1500ms (3000ms since first release) is NOT enough; still paused!
    stepEngine(state, 1500, config);
    expect(state.mode).toBe(MODE_IDLE);
    expect(state.offset).toBe(90);

    // Remaining 500ms completes the fresh 2000ms countdown
    stepEngine(state, 500, config);
    expect(state.mode).toBe(MODE_AUTO);
  });

  it('distinguishes resumeCountdownFrom="release" vs "settle" when momentum is non-zero', () => {
    const fromReleaseCfg = makeConfig({
      resumeAfter: 1000,
      resumeCountdownFrom: COUNTDOWN_FROM_RELEASE,
    });
    const fromSettleCfg = makeConfig({
      resumeAfter: 1000,
      resumeCountdownFrom: COUNTDOWN_FROM_SETTLE,
    });

    const releaseState = makeState({ offset: 0 });
    beginDrag(releaseState);
    endDrag(releaseState, 400);

    const settleState = makeState({ offset: 0 });
    beginDrag(settleState);
    endDrag(settleState, 400);

    let elapsed = 0;
    let releaseResumeMs = -1;
    let settleVelocityZeroMs = -1;
    let settleResumeMs = -1;

    while (elapsed < 5000) {
      elapsed += 16;
      stepEngine(releaseState, 16, fromReleaseCfg);
      stepEngine(settleState, 16, fromSettleCfg);

      if (releaseResumeMs < 0 && releaseState.mode === MODE_AUTO) {
        releaseResumeMs = elapsed;
      }
      if (settleVelocityZeroMs < 0 && Math.abs(settleState.velocity) < SETTLE_EPS) {
        settleVelocityZeroMs = elapsed;
      }
      if (settleResumeMs < 0 && settleState.mode === MODE_AUTO) {
        settleResumeMs = elapsed;
      }
    }

    // 'release' resumes right around 1000ms
    expect(releaseResumeMs).toBeGreaterThanOrEqual(1000);
    expect(releaseResumeMs).toBeLessThanOrEqual(1016);

    // 'settle' waits until fling settles (~1.6s), THEN counts 1000ms (~2.6s total)
    expect(settleVelocityZeroMs).toBeGreaterThan(1200);
    expect(settleResumeMs - settleVelocityZeroMs).toBeGreaterThanOrEqual(1000 - 16);
    expect(settleResumeMs - settleVelocityZeroMs).toBeLessThanOrEqual(1000 + 32);
  });
});

describe('non-looping edge behavior & resize re-wrap', () => {
  it('stops at maxOffset when loop=false and edgeBehavior=EDGE_STOP', () => {
    const config = makeConfig({
      loop: false,
      maxOffset: 100,
      edgeBehavior: EDGE_STOP,
      speed: 80,
    });
    const state = makeState({ offset: 90, velocity: 80, runDir: 1 });

    for (let i = 0; i < 30; i++) {
      stepEngine(state, 16, config);
    }
    expect(state.offset).toBe(100);
    expect(state.velocity).toBe(0);
    expect(state.runDir).toBe(1);
  });

  it('ping-pongs cleanly within [0, maxOffset] when loop=false and edgeBehavior=EDGE_REVERSE', () => {
    const config = makeConfig({
      loop: false,
      maxOffset: 100,
      edgeBehavior: EDGE_REVERSE,
      speed: 120,
    });
    const state = makeState({ offset: 50, velocity: 120, runDir: 1 });

    let hitRight = false;
    let hitLeft = false;
    for (let i = 0; i < 300; i++) {
      stepEngine(state, 16, config);
      expect(state.offset).toBeGreaterThanOrEqual(0);
      expect(state.offset).toBeLessThanOrEqual(100);
      if (state.offset === 100) hitRight = true;
      if (hitRight && state.offset === 0) hitLeft = true;
    }
    expect(hitRight).toBe(true);
    expect(hitLeft).toBe(true);
  });

  it('preserves visual phase (offset mod unitWidth) when fillCopies changes on viewport resize', () => {
    const unitWidth = 150;
    // Before resize: fillCopies = 3 -> cycleWidth = 450, offset = 370 (unit phase = 70)
    const beforeOffset = 370;
    // After narrower resize: fillCopies = 2 -> cycleWidth = 300
    const afterOffset = rewrapOffset(beforeOffset, unitWidth * 2, true, 0);
    expect(afterOffset).toBe(70);
    expect(afterOffset % unitWidth).toBe(beforeOffset % unitWidth);
  });
});
