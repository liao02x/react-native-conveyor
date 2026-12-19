import React, { useCallback, useMemo, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import { GestureDetector } from 'react-native-gesture-handler';
import Animated from 'react-native-reanimated';
import { computeFillCopies, computeMaxOffset, computeTrackCount } from './fill';
import { CONVEYOR_DEFAULTS, type ConveyorProps } from './types';
import { useConveyorEngine } from './useConveyorEngine';
import { useConveyorPan } from './useConveyorPan';

const LAYOUT_EPSILON = 0.01;

interface ConveyorActiveStageProps<T> extends ConveyorProps<T> {
  initialViewportWidth: number;
  onViewportWidthChange: (width: number) => void;
}

function ConveyorActiveStage<T>({
  data,
  renderItem,
  keyExtractor,
  autoPlay = CONVEYOR_DEFAULTS.autoPlay,
  speed = CONVEYOR_DEFAULTS.speed,
  direction = CONVEYOR_DEFAULTS.direction,
  loop = CONVEYOR_DEFAULTS.loop,
  edgeBehavior = CONVEYOR_DEFAULTS.edgeBehavior,
  fillMode = CONVEYOR_DEFAULTS.fillMode,
  itemSpacing = CONVEYOR_DEFAULTS.itemSpacing,
  interaction,
  style,
  contentContainerStyle,
  testID = 'conveyor',
  initialViewportWidth,
  onViewportWidthChange,
}: ConveyorActiveStageProps<T>): React.ReactElement {
  const interactionEnabled =
    interaction?.enabled ?? CONVEYOR_DEFAULTS.interactionEnabled;
  const resumeAfter = interaction?.resumeAfter ?? CONVEYOR_DEFAULTS.resumeAfter;
  const momentum = interaction?.momentum ?? CONVEYOR_DEFAULTS.momentum;
  const resumeCountdownFrom =
    interaction?.resumeCountdownFrom ?? CONVEYOR_DEFAULTS.resumeCountdownFrom;

  const safeItemSpacing =
    itemSpacing > 0 && Number.isFinite(itemSpacing) ? itemSpacing : 0;

  const [viewportWidth, setViewportWidth] = useState(initialViewportWidth);
  const [unitWidth, setUnitWidth] = useState(0);
  const [trackWidth, setTrackWidth] = useState(0);

  const isMeasured = viewportWidth > 0 && unitWidth > 0;

  const onViewportLayout = useCallback(
    (event: LayoutChangeEvent) => {
      const nextWidth = event.nativeEvent.layout.width;
      onViewportWidthChange(nextWidth);
      setViewportWidth((prev) =>
        Math.abs(prev - nextWidth) > LAYOUT_EPSILON ? nextWidth : prev,
      );
    },
    [onViewportWidthChange],
  );

  const onUnitLayout = useCallback((event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width;
    setUnitWidth((prev) =>
      Math.abs(prev - nextWidth) > LAYOUT_EPSILON ? nextWidth : prev,
    );
  }, []);

  const onPrimaryTrackLayout = useCallback((event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width;
    setTrackWidth((prev) =>
      Math.abs(prev - nextWidth) > LAYOUT_EPSILON ? nextWidth : prev,
    );
  }, []);

  const fillCopies = useMemo(
    () =>
      computeFillCopies({
        fillMode,
        unitWidth,
        viewportWidth,
        autoPlay,
        loop,
      }),
    [fillMode, unitWidth, viewportWidth, autoPlay, loop],
  );

  // Use the primary track's actual Yoga-rounded width when within sub-pixel rounding tolerance
  // of `unitWidth * fillCopies` so `track-1` starts at the exact wrap period with zero sub-pixel seam.
  const nominalCycleWidth = isMeasured ? unitWidth * fillCopies : 0;
  const subpixelTolerance = Math.max(1.5, fillCopies);
  const cycleWidth =
    isMeasured &&
    trackWidth > 0 &&
    Math.abs(trackWidth - nominalCycleWidth) <= subpixelTolerance
      ? trackWidth
      : nominalCycleWidth;

  const trackCount = useMemo(
    () =>
      computeTrackCount({
        loop,
        cycleWidth,
        viewportWidth,
      }),
    [loop, cycleWidth, viewportWidth],
  );

  const maxOffset = useMemo(
    () =>
      loop ? 0 : computeMaxOffset(cycleWidth, viewportWidth, safeItemSpacing),
    [loop, cycleWidth, viewportWidth, safeItemSpacing],
  );

  const engine = useConveyorEngine({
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
  });

  const panGesture = useConveyorPan({
    engine,
    enabled: interactionEnabled,
    testID: `${testID}-pan`,
  });

  const itemWrapperStyle = useMemo(
    () =>
      safeItemSpacing > 0
        ? [styles.item, { marginRight: safeItemSpacing }]
        : styles.item,
    [safeItemSpacing],
  );

  const scrollContainerStyle = useMemo(
    () =>
      contentContainerStyle
        ? [styles.scrollContent, contentContainerStyle]
        : styles.scrollContent,
    [contentContainerStyle],
  );

  return (
    <GestureDetector gesture={panGesture}>
      <View
        testID={`${testID}-viewport`}
        style={[styles.viewport, style]}
        onLayout={onViewportLayout}
      >
        <ScrollView
          horizontal
          scrollEnabled={false}
          showsHorizontalScrollIndicator={false}
          bounces={false}
          overScrollMode="never"
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={scrollContainerStyle}
        >
          <Animated.View
            testID={`${testID}-row`}
            style={[
              styles.row,
              !isMeasured && styles.unmeasured,
              engine.trackRowAnimatedStyle,
            ]}
          >
            {Array.from({ length: trackCount }, (_, trackIndex) => (
              <View
                key={`track-${trackIndex}`}
                testID={`${testID}-track-${trackIndex}`}
                style={styles.track}
                onLayout={trackIndex === 0 ? onPrimaryTrackLayout : undefined}
              >
                {Array.from({ length: fillCopies }, (__, fillIndex) => {
                  const isPrimaryUnit = trackIndex === 0 && fillIndex === 0;
                  return (
                    <View
                      key={`unit-${trackIndex}-${fillIndex}`}
                      testID={`${testID}-unit-${trackIndex}-${fillIndex}`}
                      style={styles.unit}
                      onLayout={isPrimaryUnit ? onUnitLayout : undefined}
                      importantForAccessibility={
                        isPrimaryUnit ? 'auto' : 'no-hide-descendants'
                      }
                      accessibilityElementsHidden={!isPrimaryUnit}
                      aria-hidden={!isPrimaryUnit}
                    >
                      {data.map((item, itemIndex) => {
                        const baseKey = keyExtractor
                          ? keyExtractor(item, itemIndex)
                          : String(itemIndex);
                        return (
                          <View
                            key={`${trackIndex}-${fillIndex}-${baseKey}`}
                            style={itemWrapperStyle}
                          >
                            {renderItem({ item, index: itemIndex })}
                          </View>
                        );
                      })}
                    </View>
                  );
                })}
              </View>
            ))}
          </Animated.View>
        </ScrollView>
      </View>
    </GestureDetector>
  );
}

export function Conveyor<T>(props: ConveyorProps<T>): React.ReactElement {
  const { data, style, ListEmptyComponent, testID = 'conveyor' } = props;
  const [lastViewportWidth, setLastViewportWidth] = useState(0);

  const handleViewportWidth = useCallback((nextWidth: number) => {
    setLastViewportWidth((prev) =>
      Math.abs(prev - nextWidth) > LAYOUT_EPSILON ? nextWidth : prev,
    );
  }, []);

  const onEmptyViewportLayout = useCallback(
    (event: LayoutChangeEvent) => {
      handleViewportWidth(event.nativeEvent.layout.width);
    },
    [handleViewportWidth],
  );

  if (data.length === 0) {
    const emptyNode = !ListEmptyComponent ? null : React.isValidElement(
        ListEmptyComponent,
      ) ? (
      ListEmptyComponent
    ) : (
      <ListEmptyComponent />
    );

    return (
      <View
        testID={`${testID}-viewport`}
        style={[styles.viewport, style]}
        onLayout={onEmptyViewportLayout}
      >
        {emptyNode}
      </View>
    );
  }

  return (
    <ConveyorActiveStage
      {...props}
      initialViewportWidth={lastViewportWidth}
      onViewportWidthChange={handleViewportWidth}
    />
  );
}


const styles = StyleSheet.create({
  viewport: {
    overflow: 'hidden',
    width: '100%',
  },
  scrollContent: {
    flexDirection: 'row',
    alignItems: 'center',
    direction: 'ltr',
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    direction: 'ltr',
  },
  unmeasured: {
    opacity: 0,
  },
  track: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    direction: 'ltr',
  },
  unit: {
    flexDirection: 'row',
    alignItems: 'center',
    flexShrink: 0,
    direction: 'ltr',
  },
  item: {
    flexShrink: 0,
  },
});
