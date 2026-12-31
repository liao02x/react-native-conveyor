# react-native-conveyor

[![npm version](https://img.shields.io/npm/v/react-native-conveyor.svg)](https://www.npmjs.com/package/react-native-conveyor)
[![CI](https://github.com/liao02x/react-native-conveyor/actions/workflows/ci.yml/badge.svg)](https://github.com/liao02x/react-native-conveyor/actions/workflows/ci.yml)
[![TypeScript](https://img.shields.io/badge/types-TypeScript-3178C6.svg)](https://www.npmjs.com/package/react-native-conveyor)
[![License: MIT](https://img.shields.io/npm/l/react-native-conveyor.svg)](./LICENSE)
[![Open in Expo Snack](https://img.shields.io/badge/Try_it-Expo_Snack-000020.svg?logo=expo&logoColor=white)](https://snack.expo.dev/ONYPcGSKyR615G0NEh-UJ?platform=mydevice)

A continuous UI-thread horizontal marquee & interactive conveyor carousel for **React Native** and **Expo**, powered by **Reanimated** (`useFrameCallback` + shared values) and **Gesture Handler** (`usePanGesture` on v3 / `Gesture.Pan()` on v2).

Items glide continuously like a conveyor belt—users can touch to pause immediately, drag smoothly in either direction across loop boundaries, and release to let the conveyor automatically resume after an idle delay.

---

## Interactive Playground (Expo Go & Web)

Try the full interactive playground directly on your phone in **Expo Go** or in your browser—no cloning required:

[![Run on Expo Go](https://img.shields.io/badge/Run_on_Phone-Expo_Go_(QR_Code)-000020?style=for-the-badge&logo=expo&logoColor=white)](https://snack.expo.dev/ONYPcGSKyR615G0NEh-UJ?platform=mydevice)
[![Open Web Preview](https://img.shields.io/badge/Open_in_Browser-Expo_Snack_Editor-4630EB?style=for-the-badge&logo=expo&logoColor=white)](https://snack.expo.dev/ONYPcGSKyR615G0NEh-UJ?platform=web)

> Scan the QR code on the **My Device** tab with **Expo Go** on iOS or Android to test 60/120 FPS UI-thread scrolling, drag-to-pause, momentum coasting, and live prop controls on real hardware.

---

## Features

- **100% UI-Thread Continuous Motion** — Driven by Reanimated `useFrameCallback` and shared values with zero per-frame JS timers or React re-renders.
- **Shared Offset Manual Drag & Idle Auto-Resume** — Touch-down pauses immediately (`onBegin`), manual dragging manipulates the exact same `offset` shared value, and automatic motion eases back in after `interaction.resumeAfter` ms (resetting on any new touch).
- **Gapless Infinite Looping** — Renders repeated cycle tracks in a single `translateX: -offset` row and normalizes `offset` modularly (`((offset % W) + W) % W`) with Yoga sub-pixel track-width alignment so loop boundaries are invisible.
- **Decoupled Viewport Fill Modes** — Independently duplicates short or single-item content to fill the viewport (`'duplicate'`, `'none'`, `'auto'`) while supporting variable-width items and uniform `itemSpacing`.
- **Dynamic Prop & Layout Updates** — Changing `speed` or `direction` mid-scroll preserves position; resizing the viewport or updating `data` recalculates copy counts and re-wraps `offset` on the UI thread.
- **Accessibility & RTL Ready** — Hides duplicated clones from VoiceOver and TalkBack, respects OS **Reduce Motion**, and preserves physical horizontal track coordinates even under RTL device locales.

---

## Installation

```bash
npm install react-native-conveyor
```

Ensure the peer dependencies matching your stack are installed:

```bash
# Expo SDK 54+ / Reanimated 4 (includes react-native-worklets)
npx expo install react-native-reanimated react-native-worklets react-native-gesture-handler

# Expo SDK 52–53 / Reanimated 3.16+ (worklets are bundled inside Reanimated 3)
npx expo install react-native-reanimated react-native-gesture-handler
```

| Peer Dependency | Supported Versions | Notes |
|---|---|---|
| `react` | `>= 18.0.0` | React 18 & 19 |
| `react-native` | `>= 0.75.0` | Old & New Architecture (Expo SDK 52+) |
| `react-native-reanimated` | `>= 3.16.0` or `>= 4.0.0` | Uses `.get()` / `.set()` & `useFrameCallback` |
| `react-native-gesture-handler` | `>= 2.9.0` or `>= 3.0.0` | Auto-uses `usePanGesture` on v3 or `Gesture.Pan()` on v2 |
| `react-native-worklets` | `>= 0.5.0` *(optional)* | Required only by Reanimated 4 |

Wrap your app root (or navigation root) with `<GestureHandlerRootView>` from `react-native-gesture-handler`.

---

## Quick Usage

```tsx
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { Conveyor } from 'react-native-conveyor';

export function BrandTicker({ items }: { items: BrandItem[] }) {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <Conveyor
        data={items}
        keyExtractor={(item) => item.id}
        renderItem={({ item, index }) => <Card item={item} index={index} />}
        autoPlay
        speed={40}
        direction="left"
        loop
        fillMode="duplicate"
        itemSpacing={12}
        interaction={{
          enabled: true,
          resumeAfter: 2000,
          momentum: 0,
          resumeCountdownFrom: 'release',
        }}
      />
    </GestureHandlerRootView>
  );
}
```


---

## API Reference

### `ConveyorProps<T>`

| Prop | Type | Default | Description |
|---|---|---|---|
| `data` | `readonly T[]` | **required** | Items to display horizontally. |
| `renderItem` | `({ item: T, index: number }) => ReactElement \| null` | **required** | Renders an item. `index` is always the item's index in `data` (`0 .. data.length - 1`), even inside duplicated fill/loop copies. |
| `keyExtractor` | `(item: T, index: number) => string` | `String(index)` | Extracts a stable key per item within a unit copy. |
| `autoPlay` | `boolean` | `true` | Enables continuous automatic scrolling. Suppressed automatically when OS **Reduce Motion** is enabled. |
| `speed` | `number` | `40` | Scroll speed in pixels per second (`>= 0`). Changing `speed` dynamically preserves the current scroll offset. |
| `direction` | `'left' \| 'right'` | `'left'` | `'left'` moves items right-to-left; `'right'` moves items left-to-right. |
| `loop` | `boolean` | `true` | Seamlessly repeats content indefinitely. When `false`, scrolling is bounded to `[0, maxOffset]`. |
| `edgeBehavior` | `'stop' \| 'reverse'` | `'stop'` | Boundary behavior when `loop={false}`: `'stop'` halts at the content edge; `'reverse'` ping-pongs direction. |
| `fillMode` | `'none' \| 'duplicate' \| 'auto'` | `'duplicate'` | Handling when content is narrower than the viewport: `'none'` renders 1 unit per cycle; `'duplicate'` repeats the unit to cover the viewport; `'auto'` duplicates when `autoPlay` or `loop` is enabled. |
| `itemSpacing` | `number` | `0` | Horizontal spacing in pixels placed after every item (kept uniform across fill and loop boundaries). |
| `interaction` | `ConveyorInteractionConfig` | see below | Manual drag and idle-resumption options. |
| `style` | `StyleProp<ViewStyle>` | `undefined` | Style applied to the outer `overflow: 'hidden'` viewport container. |
| `contentContainerStyle` | `StyleProp<ViewStyle>` | `undefined` | Style applied to the inner track container (e.g. `paddingVertical` so card drop shadows aren't clipped). |
| `ListEmptyComponent` | `ComponentType \| ReactElement \| null` | `undefined` | Rendered when `data` is empty. |
| `testID` | `string` | `'conveyor'` | Prefix for `${testID}-viewport`, `${testID}-row`, `${testID}-pan`, `${testID}-track-i`, and `${testID}-unit-i-j`. |

### `ConveyorInteractionConfig`

| Field | Type | Default | Description |
|---|---|---|---|
| `enabled` | `boolean` | `true` | Enables manual horizontal dragging. |
| `resumeAfter` | `number` | `2000` | Milliseconds of idle time after release before automatic scrolling resumes. Any new touch resets this countdown. |
| `momentum` | `number` | `0` | Multiplier (`>= 0`) applied to release velocity for post-drag fling coasting (`0` stops immediately on release; `1` uses full release velocity). |
| `resumeCountdownFrom` | `'release' \| 'settle'` | `'release'` | `'release'` starts the `resumeAfter` countdown on finger lift; `'settle'` waits until momentum velocity settles near zero. |

---

## Architecture Overview

1. **Animation Offset & Invisible Loop Boundary (`src/math.ts`, `src/engine.ts`)**
   - A single Reanimated shared value `offset` represents the viewport's left edge in `[0, cycleWidth)` and drives `transform: [{ translateX: -offset }]` on one flex row of repeated tracks.
   - Because tracks repeat with period `W = cycleWidth` (refined to `track-0`'s exact Yoga-rounded pixel width), modular wrapping `((offset % W) + W) % W` never changes what is drawn on screen.
2. **Independent Fill & Loop Layers (`src/fill.ts`)**
   - **Unit:** `data` rendered once, measured via `onLayout` on the primary unit only (never measured per frame).
   - **Cycle (fill layer):** `unit × fillCopies` (`computeFillCopies`) ensures short content fills the viewport when `fillMode="duplicate"`.
   - **Row (loop layer):** `cycle × trackCount` (`computeTrackCount` = `ceil(viewportWidth / cycleWidth) + 1` when `loop={true}`) guarantees `[offset, offset + viewportWidth)` is covered without gaps in both directions, even when `fillMode="none"`.
3. **UI-Thread Gesture & Idle State Machine (`src/useConveyorEngine.ts`, `src/useConveyorPan.ts`)**
   - `MODE_AUTO` ↔ `MODE_DRAGGING` ↔ `MODE_IDLE` runs entirely inside Reanimated/Gesture Handler worklets.
   - The idle countdown advances inside `useFrameCallback` (`idleElapsed += dtMs`) rather than a JS `setTimeout`, avoiding JS-thread round trips and pausing naturally when the app is backgrounded.
   - `activeOffsetX: [-10, 10]`, `failOffsetY: [-10, 10]`, and `maxPointers: 1` allow child `Pressable` `onPress` callbacks and parent vertical `ScrollView`s to coexist cleanly.

---

## Development & Example Playground

This repository includes an interactive Expo playground under [`example/`](./example).

```bash
npm install
npm run build        # Compile ESM, CommonJS, and TypeScript declarations into lib/
npm test             # Run Jest unit, Babel worklet AST audit, & component integration tests
npm run typecheck    # Strict TypeScript check across library and example app
npm run lint         # ESLint check across library and example app
npm run example      # Launch the interactive Expo playground (Expo Go on iOS / Android)
```

---

## License

[MIT](./LICENSE)
