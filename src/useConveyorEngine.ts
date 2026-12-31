import { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, Platform } from 'react-native';
import {
  useAnimatedReaction,
  useAnimatedStyle,
  useFrameCallback,
  useReducedMotion,
  useSharedValue,
  type FrameInfo,
  type SharedValue,
} from 'react-native-reanimated';
import {
  COUNTDOWN_FROM_RELEASE,
  COUNTDOWN_FROM_SETTLE,
  EDGE_REVERSE,
  EDGE_STOP,
  MODE_AUTO,
  rewrapOffset,
  stepEngine,
  type EngineConfig,
  type EngineCountdownOrigin,
  type EngineEdgeBehavior,
  type EngineMode,
  type EngineState,
} from './engine';
import { clampFrameDt } from './math';
import type {
  ConveyorDirection,
  ConveyorEdgeBehavior,
  ConveyorResumeCountdownFrom,
} from './types';
import { normalizeWorkletClosure } from './workletCompat';

export interface UseConveyorEngineParams {
  cycleWidth: number;
  maxOffset: number;
  autoPlay: boolean;
  speed: number;
  direction: ConveyorDirection;
  loop: boolean;
  edgeBehavior: ConveyorEdgeBehavior;
  resumeAfter: number;
  momentum: number;
  resumeCountdownFrom: ConveyorResumeCountdownFrom;
  interactionEnabled: boolean;
  enabled?: boolean;
}

export interface ConveyorEngineHandle {
  offset: SharedValue<number>;
  velocity: SharedValue<number>;
  mode: SharedValue<EngineMode>;
  idleElapsed: SharedValue<number>;
  runDir: SharedValue<1 | -1>;
  cycleWidthSV: SharedValue<number>;
  maxOffsetSV: SharedValue<number>;
  loopSV: SharedValue<boolean>;
  momentumSV: SharedValue<number>;
  interactionEnabledSV: SharedValue<boolean>;
  trackRowAnimatedStyle: ReturnType<typeof useAnimatedStyle>;
}

export function useConveyorEngine({
  cycleWidth,
  maxOffset,
  autoPlay,
  speed,
  direction,
  loop,
  edgeBehavior,
  resumeAfter,
  momentum,
  resumeCountdownFrom,
  interactionEnabled,
  enabled = true,
}: UseConveyorEngineParams): ConveyorEngineHandle {
  const initialReducedMotion = Boolean(useReducedMotion());
  const [osReducedMotion, setOsReducedMotion] = useState<boolean | null>(null);

  useEffect(() => {
    let mounted = true;
    AccessibilityInfo.isReduceMotionEnabled?.()
      .then((isReduced) => {
        if (mounted && typeof isReduced === 'boolean') {
          setOsReducedMotion((prev) =>
            (prev ?? initialReducedMotion) === isReduced ? prev : isReduced,
          );
        }
      })
      .catch(() => {});

    const subscription = AccessibilityInfo.addEventListener?.(
      'reduceMotionChanged',
      (isReduced: boolean) => {
        if (mounted) {
          setOsReducedMotion(isReduced);
        }
      },
    );

    return () => {
      mounted = false;
      subscription?.remove?.();
    };
  }, [initialReducedMotion]);

  const reducedMotion = osReducedMotion ?? initialReducedMotion;

  const effectiveAutoPlay = autoPlay && !reducedMotion;
  const safeSpeed = speed > 0 && Number.isFinite(speed) ? speed : 0;
  const safeResumeAfter =
    resumeAfter >= 0 && Number.isFinite(resumeAfter) ? resumeAfter : 0;
  const safeMomentum = momentum >= 0 && Number.isFinite(momentum) ? momentum : 0;
  const initialDirSign: 1 | -1 = direction === 'right' ? -1 : 1;
  const encodedEdge: EngineEdgeBehavior =
    edgeBehavior === 'reverse' ? EDGE_REVERSE : EDGE_STOP;
  const encodedCountdown: EngineCountdownOrigin =
    resumeCountdownFrom === 'settle'
      ? COUNTDOWN_FROM_SETTLE
      : COUNTDOWN_FROM_RELEASE;

  // UI-thread animation state
  const offset = useSharedValue(0);
  const velocity = useSharedValue(
    effectiveAutoPlay ? safeSpeed * initialDirSign : 0,
  );
  const mode = useSharedValue<EngineMode>(MODE_AUTO);
  const idleElapsed = useSharedValue(0);
  const runDir = useSharedValue<1 | -1>(initialDirSign);

  // Prop mirrors (mutated strictly inside useEffect to satisfy Reanimated strict mode)
  const cycleWidthSV = useSharedValue(cycleWidth);
  const maxOffsetSV = useSharedValue(maxOffset);
  const speedSV = useSharedValue(safeSpeed);
  const autoPlaySV = useSharedValue(effectiveAutoPlay);
  const loopSV = useSharedValue(loop);
  const edgeBehaviorSV = useSharedValue<EngineEdgeBehavior>(encodedEdge);
  const resumeAfterSV = useSharedValue(safeResumeAfter);
  const momentumSV = useSharedValue(safeMomentum);
  const resumeCountdownFromSV =
    useSharedValue<EngineCountdownOrigin>(encodedCountdown);
  const interactionEnabledSV = useSharedValue(interactionEnabled);

  useEffect(() => {
    cycleWidthSV.set(cycleWidth);
    maxOffsetSV.set(maxOffset);
    loopSV.set(loop);
  }, [cycleWidth, maxOffset, loop, cycleWidthSV, maxOffsetSV, loopSV]);

  useEffect(() => {
    speedSV.set(safeSpeed);
    autoPlaySV.set(effectiveAutoPlay);
    if (reducedMotion) {
      velocity.set(0);
    }
    edgeBehaviorSV.set(encodedEdge);
    resumeAfterSV.set(safeResumeAfter);
    momentumSV.set(safeMomentum);
    resumeCountdownFromSV.set(encodedCountdown);
  }, [
    safeSpeed,
    effectiveAutoPlay,
    reducedMotion,
    encodedEdge,
    safeResumeAfter,
    safeMomentum,
    encodedCountdown,
    speedSV,
    autoPlaySV,
    velocity,
    edgeBehaviorSV,
    resumeAfterSV,
    momentumSV,
    resumeCountdownFromSV,
  ]);

  // Restore runtime direction whenever `direction`, `loop`, or `edgeBehavior` changes
  // (e.g. after `edgeBehavior="reverse"` flipped `runDir` while `loop={false}`).
  useEffect(() => {
    runDir.set(direction === 'right' ? -1 : 1);
  }, [direction, loop, edgeBehavior, runDir]);

  useEffect(() => {
    interactionEnabledSV.set(interactionEnabled);
    if (!interactionEnabled) {
      mode.set(MODE_AUTO);
      idleElapsed.set(0);
    }
  }, [interactionEnabled, interactionEnabledSV, mode, idleElapsed]);

  // Re-normalize offset on the UI thread whenever cycle geometry or loop mode changes.
  const prepareReaction = normalizeWorkletClosure(() => {
    'worklet';
    return {
      w: cycleWidthSV.get(),
      l: loopSV.get(),
      m: maxOffsetSV.get(),
    };
  });
  const applyReaction = normalizeWorkletClosure(
    (
      curr: { w: number; l: boolean; m: number },
      prev: { w: number; l: boolean; m: number } | null,
    ) => {
      'worklet';
      if (
        prev !== null &&
        curr.w > 0 &&
        (curr.w !== prev.w || curr.l !== prev.l || curr.m !== prev.m)
      ) {
        const currentOffset = offset.get();
        const nextOffset = rewrapOffset(currentOffset, curr.w, curr.l, curr.m);
        if (nextOffset !== currentOffset) {
          offset.set(nextOffset);
        }
      }
    },
  );
  useAnimatedReaction(
    prepareReaction,
    applyReaction,
    Platform.OS === 'web'
      ? [cycleWidthSV, loopSV, maxOffsetSV, offset]
      : undefined,
  );

  const onFrame = useCallback(
    (frameInfo: FrameInfo) => {
      'worklet';
      const dtMs = clampFrameDt(frameInfo.timeSincePreviousFrame);
      if (dtMs <= 0) {
        return;
      }
      const w = cycleWidthSV.get();
      if (w <= 0) {
        return;
      }

      const prevOffset = offset.get();
      const prevVelocity = velocity.get();
      const prevMode = mode.get();
      const prevIdle = idleElapsed.get();
      const prevRunDir = runDir.get();

      const state: EngineState = {
        offset: prevOffset,
        velocity: prevVelocity,
        mode: prevMode,
        idleElapsed: prevIdle,
        runDir: prevRunDir,
      };
      const config: EngineConfig = {
        cycleWidth: w,
        maxOffset: maxOffsetSV.get(),
        speed: speedSV.get(),
        autoPlay: autoPlaySV.get(),
        loop: loopSV.get(),
        edgeBehavior: edgeBehaviorSV.get(),
        resumeAfter: resumeAfterSV.get(),
        resumeCountdownFrom: resumeCountdownFromSV.get(),
      };

      stepEngine(state, dtMs, config);

      if (state.offset !== prevOffset) {
        offset.set(state.offset);
      }
      if (state.velocity !== prevVelocity) {
        velocity.set(state.velocity);
      }
      if (state.mode !== prevMode) {
        mode.set(state.mode);
      }
      if (state.idleElapsed !== prevIdle) {
        idleElapsed.set(state.idleElapsed);
      }
      if (state.runDir !== prevRunDir) {
        runDir.set(state.runDir);
      }
    },
    [
      cycleWidthSV,
      maxOffsetSV,
      speedSV,
      autoPlaySV,
      loopSV,
      edgeBehaviorSV,
      resumeAfterSV,
      resumeCountdownFromSV,
      offset,
      velocity,
      mode,
      idleElapsed,
      runDir,
    ],
  );

  // Work around Reanimated 4.x's `useFrameCallback(cb, autostart)` bug where changing
  // `autostart` from `false -> true` reads stale `ref.current.isActive` instead of `autostart`.
  const frameCallback = useFrameCallback(
    normalizeWorkletClosure(onFrame),
    true,
  );
  useEffect(() => {
    if (frameCallback.isActive !== enabled) {
      frameCallback.setActive(enabled);
    }
  }, [frameCallback, enabled]);

  const styleUpdater = normalizeWorkletClosure(() => {
    'worklet';
    return {
      transform: [{ translateX: -offset.get() }],
    };
  });
  const trackRowAnimatedStyle = useAnimatedStyle(
    styleUpdater,
    Platform.OS === 'web' ? [offset] : undefined,
  );

  return {
    offset,
    velocity,
    mode,
    idleElapsed,
    runDir,
    cycleWidthSV,
    maxOffsetSV,
    loopSV,
    momentumSV,
    interactionEnabledSV,
    trackRowAnimatedStyle,
  };
}
