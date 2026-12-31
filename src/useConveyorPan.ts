import { useMemo } from 'react';
import * as RNGH from 'react-native-gesture-handler';
import type { PanGesture } from 'react-native-gesture-handler';
import { useSharedValue } from 'react-native-reanimated';
import { beginDrag, endDrag, updateDrag, type EngineState } from './engine';
import type { ConveyorEngineHandle } from './useConveyorEngine';
import { normalizeWorkletClosure } from './workletCompat';

export type ConveyorPanGesture = PanGesture;

export interface UseConveyorPanParams {
  engine: ConveyorEngineHandle;
  /**
   * Enables or disables native pan recognition on the JS side.
   * Used by the Gesture Handler v2 fallback (`Gesture.Pan().enabled(boolean)`),
   * which requires a plain boolean rather than a `SharedValue<boolean>`.
   * Defaults to `true`.
   */
  enabled?: boolean;
  testID?: string;
}

interface ConveyorPanCallbacks {
  onBegin: () => void;
  onDeltaX: (changeX: number) => void;
  onReleaseVelocity: (velocityX: number, canceled: boolean) => void;
  onFinalize: () => void;
}

type RnghPanHook = typeof RNGH.usePanGesture;
type RnghPanConfig = Parameters<RnghPanHook>[0];
type RnghPanBuilderFactory = typeof RNGH.Gesture.Pan;

interface RnghRuntimeNamespace {
  usePanGesture?: RnghPanHook;
  Gesture?: {
    Pan?: RnghPanBuilderFactory;
  };
}

const rnghRuntime = RNGH as unknown as RnghRuntimeNamespace;
const usePanGestureHook = rnghRuntime.usePanGesture;

function useConveyorPanCallbacks(
  engine: ConveyorEngineHandle,
): ConveyorPanCallbacks {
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

  // Captures release velocity during deactivation/end so `onFinalize` can apply it
  // consistently across normal releases and failed/tap gestures in both RNGH v2 and v3.
  const releaseVelocity = useSharedValue(0);

  return useMemo<ConveyorPanCallbacks>(() => {
    const onBegin = () => {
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
    };

    const onDeltaX = (changeX: number) => {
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
      updateDrag(state, changeX, w, loopSV.get(), maxOffsetSV.get());
      if (state.offset !== prevOffset) {
        offset.set(state.offset);
      }
    };

    const onReleaseVelocity = (velocityX: number, canceled: boolean) => {
      'worklet';
      if (!interactionEnabledSV.get() || canceled) {
        releaseVelocity.set(0);
        return;
      }
      const m = momentumSV.get();
      releaseVelocity.set(m > 0 ? -velocityX * m : 0);
    };

    const onFinalize = () => {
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
    };

    return {
      onBegin: normalizeWorkletClosure(onBegin),
      onDeltaX: normalizeWorkletClosure(onDeltaX),
      onReleaseVelocity: normalizeWorkletClosure(onReleaseVelocity),
      onFinalize: normalizeWorkletClosure(onFinalize),
    };
  }, [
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
  ]);
}

function useConveyorPanV3({
  engine,
  testID,
}: UseConveyorPanParams): ConveyorPanGesture {
  const callbacks = useConveyorPanCallbacks(engine);
  const { interactionEnabledSV } = engine;
  const { onBegin, onDeltaX, onReleaseVelocity, onFinalize } = callbacks;

  const panConfig = useMemo<RnghPanConfig>(
    () => ({
      testID,
      enabled: interactionEnabledSV,
      maxPointers: 1,
      activeOffsetX: [-10, 10],
      failOffsetY: [-10, 10],
      onBegin,
      onUpdate: normalizeWorkletClosure((event: { changeX: number }) => {
        'worklet';
        onDeltaX(event.changeX);
      }),
      onDeactivate: normalizeWorkletClosure(
        (event: { velocityX: number; canceled?: boolean }) => {
          'worklet';
          onReleaseVelocity(event.velocityX, Boolean(event.canceled));
        },
      ),
      onFinalize,
    }),
    [
      testID,
      interactionEnabledSV,
      onBegin,
      onDeltaX,
      onReleaseVelocity,
      onFinalize,
    ],
  );

  return usePanGestureHook!(panConfig);
}

function useConveyorPanV2({
  engine,
  enabled = true,
  testID,
}: UseConveyorPanParams): ConveyorPanGesture {
  const callbacks = useConveyorPanCallbacks(engine);
  const { onBegin, onDeltaX, onReleaseVelocity, onFinalize } = callbacks;

  return useMemo<ConveyorPanGesture>(() => {
    const createPan = rnghRuntime.Gesture?.Pan;
    if (typeof createPan !== 'function') {
      throw new Error(
        '[react-native-conveyor] Expected react-native-gesture-handler >= 2.9.0 (usePanGesture or Gesture.Pan).',
      );
    }

    const gesture = createPan()
      .enabled(enabled)
      .maxPointers(1)
      .activeOffsetX([-10, 10])
      .failOffsetY([-10, 10])
      .onBegin(onBegin)
      .onChange(
        normalizeWorkletClosure((event: { changeX: number }) => {
          'worklet';
          onDeltaX(event.changeX);
        }),
      )
      .onEnd(
        normalizeWorkletClosure(
          (event: { velocityX: number }, success: boolean) => {
            'worklet';
            onReleaseVelocity(event.velocityX, !success);
          },
        ),
      )
      .onFinalize(onFinalize);

    if (testID !== undefined) {
      gesture.withTestId(testID);
    }

    return gesture as unknown as ConveyorPanGesture;
  }, [
    enabled,
    testID,
    onBegin,
    onDeltaX,
    onReleaseVelocity,
    onFinalize,
  ]);
}

/**
 * Wires Gesture Handler onto the shared conveyor engine state:
 * - Prefers Gesture Handler 3's `usePanGesture` hook when available (zero v3 deprecation warnings).
 * - Falls back automatically to Gesture Handler 2's `Gesture.Pan()` builder on RNGH 2.9+.
 */
export const useConveyorPan: (
  params: UseConveyorPanParams,
) => ConveyorPanGesture =
  typeof usePanGestureHook === 'function'
    ? useConveyorPanV3
    : useConveyorPanV2;
