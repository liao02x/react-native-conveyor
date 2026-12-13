import React from 'react';
import { AccessibilityInfo, Text } from 'react-native';
import {
  act,
  fireEvent,
  render,
  screen,
} from '@testing-library/react-native';
import { GestureHandlerRootView, State } from 'react-native-gesture-handler';
import {
  createGestureController,
  fireGestureHandler,
  getByGestureTestId,
} from 'react-native-gesture-handler/jest-utils';
import { getAnimatedStyle } from 'react-native-reanimated';
import { Conveyor, type ConveyorProps } from '../index';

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

describe('Conveyor — layout, fill modes, and edge cases', () => {
  it('renders ListEmptyComponent cleanly when data is empty', async () => {
    const { unmount } = await renderConveyor({
      data: [],
      ListEmptyComponent: <Text testID="empty-view">No items</Text>,
    });

    expect(screen.getByTestId('empty-view')).toBeTruthy();
    expect(screen.queryByTestId('conveyor-row')).toBeNull();
    await unmount();
  });

  it('duplicates insufficient content and single items to fill viewport while hiding clones from screen readers', async () => {
    await renderConveyor({
      data: ['Solo'],
      fillMode: 'duplicate',
      loop: true,
      itemSpacing: 12,
    });

    // Before layout: 1 unmeasured track with 1 unit
    expect(
      screen.getAllByTestId(/^conveyor-track-/, { includeHiddenElements: true }),
    ).toHaveLength(1);

    // Viewport 320px, single item unit 80px -> fillCopies = ceil(320/80) = 4, trackCount = 2
    await measureConveyor(320, 80);

    expect(
      screen.getAllByTestId(/^conveyor-track-/, { includeHiddenElements: true }),
    ).toHaveLength(2);
    expect(
      screen.getAllByTestId(/^conveyor-unit-/, { includeHiddenElements: true }),
    ).toHaveLength(8);

    // Assistive technologies only see the single primary unit (clones are hidden)
    expect(screen.getAllByTestId(/^conveyor-unit-/)).toHaveLength(1);
    expect(
      screen.getByTestId('conveyor-unit-0-0').props.accessibilityElementsHidden,
    ).toBe(false);
    expect(
      screen.getByTestId('conveyor-unit-0-1', { includeHiddenElements: true }).props
        .accessibilityElementsHidden,
    ).toBe(true);
    expect(
      screen.getByTestId('conveyor-unit-1-0', { includeHiddenElements: true }).props
        .accessibilityElementsHidden,
    ).toBe(true);
  });

  it('keeps fill logic independent of infinite-loop track calculation when fillMode="none"', async () => {
    await renderConveyor({
      data: ['A', 'B'],
      fillMode: 'none',
      loop: true,
    });

    await measureConveyor(320, 80);

    // fillCopies = 1 (fillMode="none"), trackCount = ceil(320/80) + 1 = 5 for gapless looping
    expect(
      screen.getAllByTestId(/^conveyor-track-/, { includeHiddenElements: true }),
    ).toHaveLength(5);
    expect(
      screen.getAllByTestId(/^conveyor-unit-/, { includeHiddenElements: true }),
    ).toHaveLength(5);
  });

  it('handles content wider than the viewport without unnecessary fill duplication', async () => {
    await renderConveyor({
      data: Array.from({ length: 12 }, (_, i) => `Item-${i}`),
      fillMode: 'duplicate',
      loop: true,
    });

    await measureConveyor(360, 960);

    // fillCopies = 1, trackCount = 2
    expect(
      screen.getAllByTestId(/^conveyor-track-/, { includeHiddenElements: true }),
    ).toHaveLength(2);
    expect(
      screen.getAllByTestId(/^conveyor-unit-/, { includeHiddenElements: true }),
    ).toHaveLength(2);
  });

  it('resets stale unit measurements cleanly across non-empty -> empty -> non-empty transitions', async () => {
    const { rerender } = await renderConveyor({
      data: Array.from({ length: 12 }, (_, i) => `Wide-${i}`),
      fillMode: 'duplicate',
      loop: true,
    });

    await measureConveyor(320, 960);
    expect(
      screen.getAllByTestId(/^conveyor-unit-/, { includeHiddenElements: true }),
    ).toHaveLength(2);

    // Transition to empty
    await rerender(
      <GestureHandlerRootView>
        <Conveyor
          data={[] as string[]}
          renderItem={({ item }) => <Text>{item}</Text>}
          ListEmptyComponent={<Text testID="empty-state">Empty</Text>}
        />
      </GestureHandlerRootView>,
    );
    expect(screen.getByTestId('empty-state')).toBeTruthy();

    // Transition back to 1 narrow item: must start unmeasured (opacity 0, 1 unit) rather than reusing stale 960px width
    await rerender(
      <GestureHandlerRootView>
        <Conveyor
          data={['Solo']}
          renderItem={({ item }) => <Text>{item}</Text>}
          fillMode="duplicate"
          loop
        />
      </GestureHandlerRootView>,
    );
    expect(
      screen.getAllByTestId(/^conveyor-unit-/, { includeHiddenElements: true }),
    ).toHaveLength(1);

    // Once the new single item measures 80px (viewport width preserved as 320px), fillCopies = 4 * 2 tracks = 8
    await fireEvent(
      screen.getByTestId('conveyor-unit-0-0'),
      'layout',
      layoutEvent(80),
    );
    expect(
      screen.getAllByTestId(/^conveyor-unit-/, { includeHiddenElements: true }),
    ).toHaveLength(8);
  });
});

describe('Conveyor — continuous scrolling, direction, speed, and resize', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('scrolls continuously in both directions and wraps seamlessly at loop boundaries', async () => {
    const { rerender } = await renderConveyor({
      data: ['A', 'B', 'C'],
      speed: 100,
      direction: 'left',
      loop: true,
    });

    await measureConveyor(200, 250);
    expect(readTranslateX()).toBe(0);

    // 1s at 100px/s -> ~ -100px
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    const after1s = readTranslateX();
    expect(after1s).toBeLessThan(-90);
    expect(after1s).toBeGreaterThan(-115);

    // Advance past the 250px loop boundary (total 3s -> ~300px -> wrapped to ~ -50px)
    await act(async () => {
      jest.advanceTimersByTime(2000);
    });
    const afterWrap = readTranslateX();
    expect(afterWrap).toBeLessThan(0);
    expect(afterWrap).toBeGreaterThan(-250);
    expect(afterWrap).toBeGreaterThan(after1s);

    // Switch direction to 'right' dynamically -> reverses smoothly without resetting position
    await rerender(
      <GestureHandlerRootView>
        <Conveyor
          data={['A', 'B', 'C']}
          renderItem={({ item }) => <Text>{item}</Text>}
          speed={100}
          direction="right"
          loop
        />
      </GestureHandlerRootView>,
    );

    const rightAfterFlip = readTranslateX();
    expect(rightAfterFlip).toBeCloseTo(afterWrap, 5);

    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    expect(readTranslateX()).not.toBeCloseTo(rightAfterFlip, 1);
  });

  it('preserves scroll position when speed changes dynamically', async () => {
    const { rerender } = await renderConveyor({
      data: ['A', 'B', 'C', 'D'],
      speed: 40,
    });

    await measureConveyor(300, 500);

    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    const posBeforeSpeedChange = readTranslateX();
    expect(posBeforeSpeedChange).toBeLessThan(-35);

    await rerender(
      <GestureHandlerRootView>
        <Conveyor
          data={['A', 'B', 'C', 'D']}
          renderItem={({ item }) => <Text>{item}</Text>}
          speed={160}
        />
      </GestureHandlerRootView>,
    );

    // Immediately after rerender, scroll position has NOT reset
    expect(readTranslateX()).toBeCloseTo(posBeforeSpeedChange, 5);

    // Next 500ms moves significantly faster than 40px/s (20px)
    await act(async () => {
      jest.advanceTimersByTime(500);
    });
    const delta = Math.abs(readTranslateX() - posBeforeSpeedChange);
    expect(delta).toBeGreaterThan(45);
  });

  it('recalculates copies and re-wraps offset on viewport resize and dynamic data changes', async () => {
    const { rerender } = await renderConveyor({
      data: ['One', 'Two'],
      speed: 100,
      fillMode: 'duplicate',
    });

    // Initial: viewport 450, unit 150 -> fillCopies = 3 (cycleWidth = 450), trackCount = 2
    await measureConveyor(450, 150);
    expect(
      screen.getAllByTestId(/^conveyor-unit-/, { includeHiddenElements: true }),
    ).toHaveLength(6);

    // Advance ~3.5s -> offset ~350 (inside [300, 450))
    await act(async () => {
      jest.advanceTimersByTime(3500);
    });
    expect(readTranslateX()).toBeLessThan(-300);

    // Shrink viewport to 280 -> fillCopies = ceil(280/150) = 2 (cycleWidth = 300)
    await fireEvent(
      screen.getByTestId('conveyor-viewport'),
      'layout',
      layoutEvent(280),
    );
    await act(async () => {
      jest.advanceTimersByTime(16);
    });
    expect(
      screen.getAllByTestId(/^conveyor-unit-/, { includeHiddenElements: true }),
    ).toHaveLength(4);

    // Offset re-wrapped cleanly into (-300, 0]
    const rewrappedTx = readTranslateX();
    expect(rewrappedTx).toBeGreaterThan(-300);
    expect(rewrappedTx).toBeLessThanOrEqual(0);

    // Change data dynamically -> unit re-measures
    await rerender(
      <GestureHandlerRootView>
        <Conveyor
          data={['One', 'Two', 'Three', 'Four']}
          renderItem={({ item }) => <Text>{item}</Text>}
          speed={100}
          fillMode="duplicate"
        />
      </GestureHandlerRootView>,
    );
    await fireEvent(
      screen.getByTestId('conveyor-unit-0-0'),
      'layout',
      layoutEvent(320),
    );
    // unit 320 >= viewport 280 -> fillCopies = 1, trackCount = 2 -> 2 units total
    expect(
      screen.getAllByTestId(/^conveyor-unit-/, { includeHiddenElements: true }),
    ).toHaveLength(2);
  });
});

describe('Conveyor — gesture interaction & idle countdown', () => {
  beforeEach(() => {
    jest.useFakeTimers();
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('pauses on touch down, preserves position during drag, and resumes after resumeAfter ms', async () => {
    await renderConveyor({
      data: ['A', 'B', 'C'],
      speed: 50,
      interaction: { enabled: true, resumeAfter: 2000, momentum: 0 },
    });

    await measureConveyor(300, 500);

    // Auto-scroll 1s -> ~ -50px
    await act(async () => {
      jest.advanceTimersByTime(1000);
    });
    const beforeTouch = readTranslateX();
    expect(beforeTouch).toBeLessThan(-45);

    // Touch down -> immediately pauses even before pan activates
    const ctrl = createGestureController('conveyor-pan');
    ctrl.begin({ x: 100, y: 20 });

    await act(async () => {
      jest.advanceTimersByTime(600);
    });
    expect(readTranslateX()).toBeCloseTo(beforeTouch, 5);

    // Drag left by 60px -> shared offset increases by 60px (translateX shifts by -60px)
    ctrl.activate({ translationX: -15 });
    ctrl.update({ translationX: -60 });
    const duringDrag = readTranslateX();
    expect(duringDrag).toBeCloseTo(beforeTouch - 60, 4);

    // Release finger -> stays paused at exact dragged position during the 2000ms idle period
    ctrl.end({ translationX: -60, velocityX: -500 }); // momentum=0 ignores velocityX

    await act(async () => {
      jest.advanceTimersByTime(1900);
    });
    expect(readTranslateX()).toBeCloseTo(duringDrag, 5);

    // Past 2000ms -> automatic scrolling resumes from the preserved offset
    await act(async () => {
      jest.advanceTimersByTime(500);
    });
    expect(readTranslateX()).toBeLessThan(duringDrag - 5);
  });

  it('resets the idle countdown when a new interaction occurs before resumeAfter expires', async () => {
    await renderConveyor({
      data: ['A', 'B', 'C'],
      speed: 60,
      interaction: { enabled: true, resumeAfter: 2000 },
    });

    await measureConveyor(300, 500);
    await act(async () => {
      jest.advanceTimersByTime(16);
    });
    const startTx = readTranslateX();

    // First drag
    const ctrl1 = createGestureController('conveyor-pan');
    ctrl1.begin();
    ctrl1.activate({ translationX: -15 });
    ctrl1.update({ translationX: -40 });
    ctrl1.end({ translationX: -40, velocityX: 0 });

    const afterFirstDrag = readTranslateX();
    expect(afterFirstDrag).toBeCloseTo(startTx - 40, 4);

    // Wait 1500ms (< 2000ms)
    await act(async () => {
      jest.advanceTimersByTime(1500);
    });
    expect(readTranslateX()).toBeCloseTo(afterFirstDrag, 5);

    // Second touch/tap resets countdown to 0
    const ctrl2 = createGestureController('conveyor-pan');
    ctrl2.begin();
    ctrl2.fail();

    // Another 1500ms (3000ms since first release, 1500ms since second) -> still paused!
    await act(async () => {
      jest.advanceTimersByTime(1500);
    });
    expect(readTranslateX()).toBeCloseTo(afterFirstDrag, 5);

    // Remaining 700ms (2200ms since second release) -> resumed!
    await act(async () => {
      jest.advanceTimersByTime(700);
    });
    expect(readTranslateX()).toBeLessThan(afterFirstDrag - 5);
  });

  it('ignores manual drag gestures when interaction.enabled is false', async () => {
    await renderConveyor({
      data: ['A', 'B', 'C'],
      autoPlay: false,
      interaction: { enabled: false },
    });

    await measureConveyor(300, 500);
    await act(async () => {
      jest.advanceTimersByTime(16);
    });

    fireGestureHandler(getByGestureTestId('conveyor-pan'), [
      { state: State.BEGAN, translationX: 0 },
      { state: State.ACTIVE, translationX: -20 },
      { translationX: -120 },
      { state: State.END, translationX: -120 },
    ]);

    expect(readTranslateX()).toBe(0);
  });

  it('supports configurable momentum and non-looping edgeBehavior ("stop" and "reverse")', async () => {
    const { rerender } = await renderConveyor({
      data: ['A', 'B', 'C', 'D'],
      autoPlay: false,
      loop: false,
      edgeBehavior: 'stop',
      interaction: { enabled: true, momentum: 1, resumeAfter: 1000 },
    });

    // Viewport 300, unit 450 -> maxOffset = 150
    await measureConveyor(300, 450);

    // Fling left with velocityX = -400 -> momentum=1 coasts forward and clamps within [-150, 0]
    fireGestureHandler(getByGestureTestId('conveyor-pan'), [
      { state: State.BEGAN, translationX: 0 },
      { state: State.ACTIVE, translationX: -15 },
      { translationX: -20 },
      { state: State.END, translationX: -20, velocityX: -400 },
    ]);

    await act(async () => {
      jest.advanceTimersByTime(800);
    });
    const afterFling = readTranslateX();
    expect(afterFling).toBeLessThan(-40);
    expect(afterFling).toBeGreaterThanOrEqual(-150);

    // Enable autoPlay with edgeBehavior="reverse" -> bounces between -150 and 0
    await rerender(
      <GestureHandlerRootView>
        <Conveyor
          data={['A', 'B', 'C', 'D']}
          renderItem={({ item }) => <Text>{item}</Text>}
          autoPlay
          speed={200}
          loop={false}
          edgeBehavior="reverse"
        />
      </GestureHandlerRootView>,
    );

    await act(async () => {
      jest.advanceTimersByTime(3000);
    });
    const bouncedPos = readTranslateX();
    expect(bouncedPos).toBeGreaterThanOrEqual(-150);
    expect(bouncedPos).toBeLessThanOrEqual(0);

    // Advance until edgeBehavior="reverse" is traveling right (runDir = -1, towards 0),
    // then re-enable loop={true} with direction="left" -> must restore leftward movement
    await act(async () => {
      jest.advanceTimersByTime(900);
    });
    await rerender(
      <GestureHandlerRootView>
        <Conveyor
          data={['A', 'B', 'C', 'D']}
          renderItem={({ item }) => <Text>{item}</Text>}
          autoPlay
          speed={100}
          direction="left"
          loop
        />
      </GestureHandlerRootView>,
    );
    // Let velocity smoothly turn around from -200 -> +100, then verify steady leftward motion
    await act(async () => {
      jest.advanceTimersByTime(350);
    });
    const posWhenLoopRestored = readTranslateX();
    await act(async () => {
      jest.advanceTimersByTime(500);
    });
    // Leftward movement decreases translateX (~50px at 100px/s over 500ms, modulo 450px wrap)
    const posAfterRestore = readTranslateX();
    const wrappedLeftDelta =
      ((posWhenLoopRestored - posAfterRestore) % 450 + 450) % 450;
    expect(wrappedLeftDelta).toBeGreaterThan(35);
    expect(wrappedLeftDelta).toBeLessThan(65);
  });

  it('suppresses automatic scrolling when Reduced Motion is enabled while preserving manual drag', async () => {
    const rmSpy = jest
      .spyOn(AccessibilityInfo, 'isReduceMotionEnabled')
      .mockResolvedValue(true);

    try {
      await renderConveyor({
        data: ['A', 'B', 'C'],
        autoPlay: true,
        speed: 80,
      });

      await measureConveyor(300, 500);

      // Auto-play stays still under Reduced Motion
      await act(async () => {
        jest.advanceTimersByTime(1000);
      });
      expect(readTranslateX()).toBe(0);

      // Manual drag still works
      const ctrl = createGestureController('conveyor-pan');
      ctrl.begin();
      ctrl.activate({ translationX: -15 });
      ctrl.update({ translationX: -50 });
      ctrl.end({ translationX: -50, velocityX: 0 });
      expect(readTranslateX()).toBeCloseTo(-50, 4);
    } finally {
      rmSpy.mockRestore();
    }
  });
});
