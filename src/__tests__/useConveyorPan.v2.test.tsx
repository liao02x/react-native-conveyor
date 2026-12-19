import React from 'react';
import { Text } from 'react-native';
import {
  act,
  fireEvent,
  render,
  screen,
} from '@testing-library/react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  createGestureController,
  getByGestureTestId,
} from 'react-native-gesture-handler/jest-utils';
import { getAnimatedStyle } from 'react-native-reanimated';
import { Conveyor, type ConveyorProps } from '../index';

jest.mock('react-native-gesture-handler', () => {
  const actual = jest.requireActual<
    typeof import('react-native-gesture-handler')
  >('react-native-gesture-handler');
  return new Proxy(actual, {
    get(target, prop, receiver) {
      if (prop === 'usePanGesture') {
        return undefined;
      }
      return Reflect.get(target, prop, receiver);
    },
  });
});

const layoutEvent = (width: number, height: number = 60) => ({
  nativeEvent: { layout: { x: 0, y: 0, width, height } },
});

const getAnimatedStyleForTest = getAnimatedStyle as unknown as (
  element: unknown,
) => { transform?: { translateX?: number }[] };

function readTranslateX(testID: string = 'conveyor-row'): number {
  const style = getAnimatedStyleForTest(screen.getByTestId(testID));
  const tx = style?.transform?.[0]?.translateX ?? 0;
  return tx === 0 ? 0 : tx;
}

async function measureConveyor(viewportWidth: number, unitWidth: number) {
  await fireEvent(
    screen.getByTestId('conveyor-viewport'),
    'layout',
    layoutEvent(viewportWidth),
  );
  await fireEvent(
    screen.getByTestId('conveyor-unit-0-0'),
    'layout',
    layoutEvent(unitWidth),
  );
  await act(async () => {
    jest.advanceTimersByTime(16);
  });
}

function renderConveyor<T = string>(
  props: Partial<ConveyorProps<T>> & { data: readonly T[] },
) {
  return render(
    <GestureHandlerRootView>
      <Conveyor<T>
        renderItem={({ item, index }) => (
          <Text testID={`card-${index}`}>{String(item)}</Text>
        )}
        {...props}
      />
    </GestureHandlerRootView>,
  );
}

describe('useConveyorPan — Gesture Handler v2 (Gesture.Pan) fallback', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('automatically selects Gesture.Pan() when usePanGesture is absent and supports drag, wrap, and idle resume', async () => {
    await renderConveyor({
      data: ['A', 'B', 'C'],
      speed: 50,
      interaction: { enabled: true, resumeAfter: 2000, momentum: 0 },
    });

    await measureConveyor(300, 500);

    // Verify the v2 builder gesture instance (no v3 `detectorCallbacks` field) was registered
    const panInstance = getByGestureTestId('conveyor-pan') as unknown as Record<
      string,
      unknown
    >;
    expect('detectorCallbacks' in panInstance).toBe(false);
    expect(panInstance.handlerName).toBe('PanGestureHandler');

    // Auto-scroll 1s -> ~ -50px
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    const beforeTouch = readTranslateX();
    expect(beforeTouch).toBeLessThan(-45);

    // Touch down pauses immediately
    const ctrl = createGestureController('conveyor-pan');
    ctrl.begin({ x: 100, y: 20 });

    await act(async () => {
      jest.advanceTimersByTime(500);
    });
    expect(readTranslateX()).toBeCloseTo(beforeTouch, 5);

    // Incremental v2 `onChange` updates shared offset smoothly across move frames
    ctrl.activate({ translationX: 0 });
    ctrl.update({ translationX: -20 });
    ctrl.update({ translationX: -60 });
    const duringDrag = readTranslateX();
    expect(duringDrag).toBeCloseTo(beforeTouch - 60, 4);

    // Release -> stays paused during 2000ms idle window, then resumes from dragged offset
    ctrl.end({ translationX: -60, velocityX: -400 });

    await act(async () => {
      jest.advanceTimersByTime(1900);
    });
    expect(readTranslateX()).toBeCloseTo(duringDrag, 5);

    await act(async () => {
      jest.advanceTimersByTime(500);
    });
    expect(readTranslateX()).toBeLessThan(duringDrag - 5);
  });

  it('applies fling momentum from onEnd and ignores velocity when a gesture is cancelled', async () => {
    await renderConveyor({
      data: ['A', 'B', 'C'],
      autoPlay: false,
      interaction: {
        enabled: true,
        momentum: 1,
        resumeAfter: 2000,
      },
    });

    await measureConveyor(300, 600);

    // Cancelled pan must not inject fling momentum
    const cancelledCtrl = createGestureController('conveyor-pan');
    cancelledCtrl.begin();
    cancelledCtrl.activate({ translationX: 0 });
    cancelledCtrl.update({ translationX: -25 });
    const afterCancelledDrag = readTranslateX();
    expect(afterCancelledDrag).toBeCloseTo(-25, 4);
    cancelledCtrl.cancel({ translationX: -25, velocityX: -800 });

    await act(async () => {
      jest.advanceTimersByTime(400);
    });
    expect(readTranslateX()).toBeCloseTo(afterCancelledDrag, 4);

    // Completed fling pan coasts forward after release
    const flingCtrl = createGestureController('conveyor-pan');
    flingCtrl.begin();
    flingCtrl.activate({ translationX: 0 });
    flingCtrl.update({ translationX: -30 });
    const atRelease = readTranslateX();
    flingCtrl.end({ translationX: -30, velocityX: -300 });

    await act(async () => {
      jest.advanceTimersByTime(300);
    });
    expect(readTranslateX()).toBeLessThan(atRelease - 25);
  });

  it('disables native v2 Gesture.Pan recognition when interaction.enabled is false', async () => {
    await renderConveyor({
      data: ['A', 'B', 'C'],
      speed: 40,
      interaction: { enabled: false },
    });

    await measureConveyor(300, 500);

    const panInstance = getByGestureTestId('conveyor-pan') as unknown as {
      config: { enabled?: boolean };
    };
    expect(panInstance.config.enabled).toBe(false);

    await act(async () => {
      jest.advanceTimersByTime(500);
    });
    const beforeAttempt = readTranslateX();
    expect(beforeAttempt).toBeLessThan(-15);

    const ctrl = createGestureController('conveyor-pan');
    ctrl.begin();
    expect(readTranslateX()).toBeCloseTo(beforeAttempt, 5);

    // Automatic motion continues uninterrupted
    await act(async () => {
      jest.advanceTimersByTime(500);
    });
    expect(readTranslateX()).toBeLessThan(beforeAttempt - 15);
  });
});
