import type React from 'react';
import type { StyleProp, ViewStyle } from 'react-native';

export type ConveyorDirection = 'left' | 'right';
export type ConveyorFillMode = 'none' | 'duplicate' | 'auto';
export type ConveyorEdgeBehavior = 'stop' | 'reverse';
export type ConveyorResumeCountdownFrom = 'release' | 'settle';

export interface ConveyorRenderItemInfo<T> {
  item: T;
  /**
   * Index of the item in the original `data` array (`0 .. data.length - 1`),
   * preserved across fill and loop copies.
   */
  index: number;
}

export interface ConveyorInteractionConfig {
  /**
   * Enable manual pan/drag scrolling.
   * @default true
   */
  enabled?: boolean;
  /**
   * Idle duration in milliseconds after user release before automatic scrolling resumes.
   * Any new touch resets this countdown.
   * @default 2000
   */
  resumeAfter?: number;
  /**
   * Multiplier (>= 0) applied to the gesture's release velocity for post-drag momentum.
   * `0` stops immediately where the finger lifts; `1` uses full release velocity.
   * @default 0
   */
  momentum?: number;
  /**
   * Controls when the `resumeAfter` idle countdown begins:
   * - `'release'`: immediately when the user lifts their finger
   * - `'settle'`: once post-release momentum velocity settles near zero
   * @default 'release'
   */
  resumeCountdownFrom?: ConveyorResumeCountdownFrom;
}

export interface ConveyorProps<T> {
  /**
   * Items to display in the horizontal conveyor.
   */
  data: readonly T[];
  /**
   * Renders a single item from `data`.
   */
  renderItem: (info: ConveyorRenderItemInfo<T>) => React.ReactElement | null;
  /**
   * Extracts a unique key for an item within a unit copy.
   * Defaults to `String(index)`.
   */
  keyExtractor?: (item: T, index: number) => string;
  /**
   * Enable continuous automatic scrolling.
   * Automatically suppressed when system Reduced Motion is active.
   * @default true
   */
  autoPlay?: boolean;
  /**
   * Automatic scroll speed in pixels per second (>= 0).
   * Changing `speed` dynamically preserves the current scroll offset.
   * @default 40
   */
  speed?: number;
  /**
   * Automatic scroll direction:
   * - `'left'`: content travels right-to-left
   * - `'right'`: content travels left-to-right
   * @default 'left'
   */
  direction?: ConveyorDirection;
  /**
   * Seamlessly repeat content indefinitely.
   * When `false`, scrolling is bounded to the content edges and `edgeBehavior` governs boundaries.
   * @default true
   */
  loop?: boolean;
  /**
   * Boundary behavior when `loop={false}`:
   * - `'stop'`: halt automatic scrolling at the edge
   * - `'reverse'`: reverse automatic scrolling direction (ping-pong)
   * @default 'stop'
   */
  edgeBehavior?: ConveyorEdgeBehavior;
  /**
   * Controls content duplication when the original items are narrower than the viewport:
   * - `'none'`: keep a single copy per cycle
   * - `'duplicate'`: repeat content enough times to cover at least the viewport width
   * - `'auto'`: `'duplicate'` when `autoPlay` or `loop` is enabled, otherwise `'none'`
   * @default 'duplicate'
   */
  fillMode?: ConveyorFillMode;
  /**
   * Horizontal gap in pixels between adjacent items (including across fill and loop boundaries).
   * @default 0
   */
  itemSpacing?: number;
  /**
   * User drag and idle-resume configuration.
   */
  interaction?: ConveyorInteractionConfig;
  /**
   * Optional style for the outer viewport container.
   */
  style?: StyleProp<ViewStyle>;
  /**
   * Optional style applied to the inner track container (useful for vertical padding so item shadows aren't clipped).
   */
  contentContainerStyle?: StyleProp<ViewStyle>;
  /**
   * Rendered when `data` is empty.
   */
  ListEmptyComponent?: React.ComponentType<unknown> | React.ReactElement | null;
  /**
   * Test identifier prefix for the viewport, track row, and gesture detector.
   * @default 'conveyor'
   */
  testID?: string;
}

export const CONVEYOR_DEFAULTS = {
  autoPlay: true,
  speed: 40,
  direction: 'left' as ConveyorDirection,
  loop: true,
  edgeBehavior: 'stop' as ConveyorEdgeBehavior,
  fillMode: 'duplicate' as ConveyorFillMode,
  itemSpacing: 0,
  interactionEnabled: true,
  resumeAfter: 2000,
  momentum: 0,
  resumeCountdownFrom: 'release' as ConveyorResumeCountdownFrom,
} as const;

