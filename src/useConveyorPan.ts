import { useMemo } from 'react';
import {
  usePanGesture,
  type PanGesture,
  type PanGestureConfig,
} from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import { beginDrag, endDrag, updateDrag, type EngineState } from './engine';
import type { ConveyorEngineHandle } from './useConveyorEngine';

export interface UseConveyorPanParams {
  engine: ConveyorEngineHandle;
  testID?: string;
}

/**
 * Wires Gesture Handler 3's `usePanGesture` onto the shared conveyor engine state.
 * All callbacks run as UI-thread worklets; `panConfig` is memoized so native config
 * isn't re-dispatched on unrelated React renders.
 */
export function useConveyorPan({
  engine,
  testID,
}: UseConveyorPanParams): PanGesture {
  const {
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
  } = engine;

  // Captures release velocity in `onDeactivate` (which receives PanExtendedHandlerData)
  // so `onFinalize` can apply it consistently across normal releases and failed/tap gestures.
  const releaseVelocity = useSharedValue(0);

  const panConfig = useMemo<PanGestureConfig>(
    () => ({
      testID,
      enabled: interactionEnabledSV,
      maxPointers: 1,
      activeOffsetX: [-10, 10],
      failOffsetY: [-10, 10],
      onBegin: () => {
        'worklet';
        if (!interactionEnabledSV.get()) {
          return;
        }
        releaseVelocity.set(0);
        const state: EngineState = {
          offset: offset.get(),
          velocity: velocity.get(),
          mode: mode.get(),
          idleElapsed: idleElapsed.get(),
          runDir: runDir.get(),
        };
        beginDrag(state);
        mode.set(state.mode);
        velocity.set(state.velocity);
        idleElapsed.set(state.idleElapsed);
      },
      onUpdate: (event) => {
        'worklet';
        if (!interactionEnabledSV.get()) {
          return;
        }
        const w = cycleWidthSV.get();
        if (w <= 0) {
          return;
        }
        const prevOffset = offset.get();
        const state: EngineState = {
          offset: prevOffset,
          velocity: velocity.get(),
          mode: mode.get(),
          idleElapsed: idleElapsed.get(),
          runDir: runDir.get(),
        };
        updateDrag(state, event.changeX, w, loopSV.get(), maxOffsetSV.get());
        if (state.offset !== prevOffset) {
          offset.set(state.offset);
        }
      },
      onDeactivate: (event) => {
        'worklet';
        if (!interactionEnabledSV.get() || event.canceled) {
          releaseVelocity.set(0);
          return;
        }
        const m = momentumSV.get();
        releaseVelocity.set(m > 0 ? -event.velocityX * m : 0);
      },
      onFinalize: () => {
        'worklet';
        if (!interactionEnabledSV.get()) {
          releaseVelocity.set(0);
          return;
        }
        const rv = releaseVelocity.get();
        releaseVelocity.set(0);
        const state: EngineState = {
          offset: offset.get(),
          velocity: velocity.get(),
          mode: mode.get(),
          idleElapsed: idleElapsed.get(),
          runDir: runDir.get(),
        };
        endDrag(state, rv);
        mode.set(state.mode);
        idleElapsed.set(state.idleElapsed);
        velocity.set(state.velocity);
      },
    }),
    [
      testID,
      interactionEnabledSV,
      releaseVelocity,
      offset,
      velocity,
      mode,
      idleElapsed,
      runDir,
      cycleWidthSV,
      loopSV,
      maxOffsetSV,
      momentumSV,
    ],
  );

  return usePanGesture(panConfig);
}
