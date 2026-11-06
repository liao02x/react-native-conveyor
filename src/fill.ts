import type { ConveyorFillMode } from './types';

declare const __DEV__: boolean | undefined;

export const DEFAULT_MAX_COPIES = 50;

export interface ComputeFillCopiesParams {
  fillMode: ConveyorFillMode;
  unitWidth: number;
  viewportWidth: number;
  autoPlay: boolean;
  loop: boolean;
  maxCopies?: number;
}

export interface ComputeTrackCountParams {
  loop: boolean;
  cycleWidth: number;
  viewportWidth: number;
  maxTracks?: number;
}

/**
 * Fill layer (independent of infinite-loop track count):
 * calculates how many times the base unit must repeat within a single cycle
 * so that short content fills the viewport when requested.
 */
export function computeFillCopies({
  fillMode,
  unitWidth,
  viewportWidth,
  autoPlay,
  loop,
  maxCopies = DEFAULT_MAX_COPIES,
}: ComputeFillCopiesParams): number {
  if (
    !(unitWidth > 0) ||
    !(viewportWidth > 0) ||
    !Number.isFinite(unitWidth) ||
    !Number.isFinite(viewportWidth)
  ) {
    return 1;
  }

  const effectiveMode: 'none' | 'duplicate' =
    fillMode === 'auto' ? (autoPlay || loop ? 'duplicate' : 'none') : fillMode;

  if (effectiveMode === 'none') {
    return 1;
  }

  const needed = Math.max(1, Math.ceil(viewportWidth / unitWidth));
  if (needed > maxCopies) {
    if (typeof __DEV__ !== 'undefined' && __DEV__) {
      console.warn(
        `[react-native-conveyor] Capping fill copies at ${maxCopies} (viewportWidth=${viewportWidth}, unitWidth=${unitWidth}).`,
      );
    }
    return maxCopies;
  }
  return needed;
}

/**
 * Infinite-loop layer (independent of fill logic):
 * calculates how many cycle tracks must sit side-by-side so that for any
 * `offset` in `[0, cycleWidth)`, the visible window `[offset, offset + viewportWidth)`
 * is completely covered without gaps (`trackCount * cycleWidth >= cycleWidth + viewportWidth`).
 */
export function computeTrackCount({
  loop,
  cycleWidth,
  viewportWidth,
  maxTracks = DEFAULT_MAX_COPIES,
}: ComputeTrackCountParams): number {
  if (
    !loop ||
    !(cycleWidth > 0) ||
    !(viewportWidth > 0) ||
    !Number.isFinite(cycleWidth) ||
    !Number.isFinite(viewportWidth)
  ) {
    return 1;
  }

  const needed = Math.max(2, Math.ceil(viewportWidth / cycleWidth) + 1);
  if (needed > maxTracks) {
    if (typeof __DEV__ !== 'undefined' && __DEV__) {
      console.warn(
        `[react-native-conveyor] Capping loop tracks at ${maxTracks} (viewportWidth=${viewportWidth}, cycleWidth=${cycleWidth}).`,
      );
    }
    return maxTracks;
  }
  return needed;
}

/**
 * Computes the maximum bounded scroll offset when `loop={false}`.
 * Subtracts the trailing `itemSpacing` after the final item so the right boundary
 * aligns flush with the last item's visual edge.
 */
export function computeMaxOffset(
  cycleWidth: number,
  viewportWidth: number,
  itemSpacing: number = 0,
): number {
  if (
    !(cycleWidth > 0) ||
    !(viewportWidth > 0) ||
    !Number.isFinite(cycleWidth) ||
    !Number.isFinite(viewportWidth)
  ) {
    return 0;
  }
  const trailingGap =
    itemSpacing > 0 && Number.isFinite(itemSpacing) ? itemSpacing : 0;
  const visualContentWidth = Math.max(0, cycleWidth - trailingGap);
  return Math.max(0, visualContentWidth - viewportWidth);
}
