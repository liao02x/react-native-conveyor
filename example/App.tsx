import React, { useMemo, useState } from 'react';
import {
  Platform,
  Pressable,
  ScrollView,
  StatusBar as RNStatusBar,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import {
  Conveyor,
  type ConveyorDirection,
  type ConveyorEdgeBehavior,
  type ConveyorFillMode,
  type ConveyorResumeCountdownFrom,
} from 'react-native-conveyor';

interface DemoCardItem {
  id: string;
  label: string;
  subtitle: string;
  accent: string;
  width: number;
}

const PALETTE = [
  '#2563EB',
  '#7C3AED',
  '#DB2777',
  '#EA580C',
  '#059669',
  '#0891B2',
  '#4F46E5',
  '#DC2626',
];

const CARD_POOL: DemoCardItem[] = Array.from({ length: 20 }, (_, i) => {
  const widths = [110, 148, 96, 172, 132];
  const titles = ['Live Feed', 'Market Pulse', 'Design Sync', 'Release', 'Metrics'];
  return {
    id: `card-${i + 1}`,
    label: `#${i + 1} ${titles[i % titles.length]}`,
    subtitle: `${widths[i % widths.length]}px wide`,
    accent: PALETTE[i % PALETTE.length],
    width: widths[i % widths.length],
  };
});

const TICKER_TAGS = [
  '60/120 FPS UI Thread',
  'Seamless Wrap',
  'Variable Widths',
  'Drag & Resume',
  'Viewport Auto-Fill',
  'Zero Frame Timers',
];

type DataCountOption = 0 | 1 | 3 | 20;

function SegmentedRow<T extends string | number>({
  label,
  options,
  value,
  onChange,
  formatOption,
}: {
  label: string;
  options: readonly T[];
  value: T;
  onChange: (next: T) => void;
  formatOption?: (opt: T) => string;
}) {
  return (
    <View style={styles.controlRow}>
      <Text style={styles.controlLabel}>{label}</Text>
      <View style={styles.pillGroup}>
        {options.map((opt) => {
          const active = opt === value;
          return (
            <Pressable
              key={String(opt)}
              onPress={() => onChange(opt)}
              style={[styles.pill, active && styles.pillActive]}
            >
              <Text style={[styles.pillText, active && styles.pillTextActive]}>
                {formatOption ? formatOption(opt) : String(opt)}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function App(): React.ReactElement {
  const [dataCount, setDataCount] = useState<DataCountOption>(3);
  const [autoPlay, setAutoPlay] = useState<boolean>(true);
  const [speed, setSpeed] = useState<number>(40);
  const [direction, setDirection] = useState<ConveyorDirection>('left');
  const [loop, setLoop] = useState<boolean>(true);
  const [edgeBehavior, setEdgeBehavior] = useState<ConveyorEdgeBehavior>('stop');
  const [fillMode, setFillMode] = useState<ConveyorFillMode>('duplicate');
  const [itemSpacing, setItemSpacing] = useState<number>(12);
  const [narrowViewport, setNarrowViewport] = useState<boolean>(false);
  const [interactionEnabled, setInteractionEnabled] = useState<boolean>(true);
  const [resumeAfter, setResumeAfter] = useState<number>(2000);
  const [momentum, setMomentum] = useState<number>(0);
  const [countdownFrom, setCountdownFrom] =
    useState<ConveyorResumeCountdownFrom>('release');
  const [lastTapped, setLastTapped] = useState<string>('None yet — tap any card');

  const items = useMemo(
    () => CARD_POOL.slice(0, dataCount),
    [dataCount],
  );

  return (
    <GestureHandlerRootView style={styles.root}>
      <StatusBar style="dark" />
      <ScrollView
        style={styles.scroll}
        contentContainerStyle={styles.scrollContent}
      >
        <View style={styles.header}>
          <Text style={styles.title}>react-native-conveyor</Text>
          <Text style={styles.subtitle}>
            Continuous UI-thread conveyor + manual drag + seamless infinite loop
          </Text>
        </View>

        <View
          style={[
            styles.stageContainer,
            narrowViewport && styles.stageContainerNarrow,
          ]}
        >
          <Conveyor
            data={items}
            keyExtractor={(item) => item.id}
            autoPlay={autoPlay}
            speed={speed}
            direction={direction}
            loop={loop}
            edgeBehavior={edgeBehavior}
            fillMode={fillMode}
            itemSpacing={itemSpacing}
            contentContainerStyle={styles.conveyorContent}
            interaction={{
              enabled: interactionEnabled,
              resumeAfter,
              momentum,
              resumeCountdownFrom: countdownFrom,
            }}
            ListEmptyComponent={
              <View style={styles.emptyBox}>
                <Text style={styles.emptyText}>
                  Empty dataset (0 items) — select 1, 3, or 20 below
                </Text>
              </View>
            }
            renderItem={({ item, index }) => (
              <Pressable
                onPress={() => setLastTapped(`${item.label} (index ${index})`)}
                style={({ pressed }) => [
                  styles.card,
                  { width: item.width, borderLeftColor: item.accent },
                  pressed && styles.cardPressed,
                ]}
              >
                <View style={[styles.dot, { backgroundColor: item.accent }]} />
                <Text style={styles.cardTitle} numberOfLines={1}>
                  {item.label}
                </Text>
                <Text style={styles.cardMeta}>{item.subtitle}</Text>
              </Pressable>
            )}
          />
        </View>

        <Text style={styles.tapReadout}>Last tapped card: {lastTapped}</Text>

        <View style={styles.panel}>
          <Text style={styles.sectionHeader}>Content & Layout</Text>
          <SegmentedRow
            label="Items"
            options={[0, 1, 3, 20] as const}
            value={dataCount}
            onChange={setDataCount}
          />
          <SegmentedRow
            label="Fill mode"
            options={['duplicate', 'none', 'auto'] as const}
            value={fillMode}
            onChange={setFillMode}
          />
          <SegmentedRow
            label="Spacing"
            options={[0, 12, 24] as const}
            value={itemSpacing}
            onChange={setItemSpacing}
            formatOption={(px) => `${px}px`}
          />
          <SegmentedRow
            label="Viewport"
            options={['100%', '60%'] as const}
            value={narrowViewport ? '60%' : '100%'}
            onChange={(v) => setNarrowViewport(v === '60%')}
          />

          <Text style={[styles.sectionHeader, styles.sectionSpacer]}>
            Motion & Looping
          </Text>
          <SegmentedRow
            label="Auto-play"
            options={['On', 'Off'] as const}
            value={autoPlay ? 'On' : 'Off'}
            onChange={(v) => setAutoPlay(v === 'On')}
          />
          <SegmentedRow
            label="Speed"
            options={[5, 40, 90, 160] as const}
            value={speed}
            onChange={setSpeed}
            formatOption={(s) => `${s}px/s`}
          />
          <SegmentedRow
            label="Direction"
            options={['left', 'right'] as const}
            value={direction}
            onChange={setDirection}
          />
          <SegmentedRow
            label="Loop"
            options={['On', 'Off'] as const}
            value={loop ? 'On' : 'Off'}
            onChange={(v) => setLoop(v === 'On')}
          />
          {!loop && (
            <SegmentedRow
              label="Edge mode"
              options={['stop', 'reverse'] as const}
              value={edgeBehavior}
              onChange={setEdgeBehavior}
            />
          )}

          <Text style={[styles.sectionHeader, styles.sectionSpacer]}>
            Drag & Idle Resume
          </Text>
          <SegmentedRow
            label="Drag"
            options={['Enabled', 'Disabled'] as const}
            value={interactionEnabled ? 'Enabled' : 'Disabled'}
            onChange={(v) => setInteractionEnabled(v === 'Enabled')}
          />
          <SegmentedRow
            label="Resume in"
            options={[500, 2000, 4000] as const}
            value={resumeAfter}
            onChange={setResumeAfter}
            formatOption={(ms) => `${ms / 1000}s`}
          />
          <SegmentedRow
            label="Momentum"
            options={[0, 0.5, 1] as const}
            value={momentum}
            onChange={setMomentum}
          />
          <SegmentedRow
            label="Count from"
            options={['release', 'settle'] as const}
            value={countdownFrom}
            onChange={setCountdownFrom}
          />
        </View>

        <View style={styles.secondarySection}>
          <Text style={styles.sectionHeader}>
            Secondary Ticker (Opposite Direction, Variable Pill Widths)
          </Text>
          <Conveyor
            data={TICKER_TAGS}
            speed={32}
            direction={direction === 'left' ? 'right' : 'left'}
            itemSpacing={10}
            fillMode="duplicate"
            style={styles.tickerViewport}
            renderItem={({ item }) => (
              <View style={styles.tickerPill}>
                <Text style={styles.tickerPillText}>{item}</Text>
              </View>
            )}
          />
        </View>
      </ScrollView>
    </GestureHandlerRootView>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    paddingTop:
      Platform.OS === 'android' ? (RNStatusBar.currentHeight ?? 24) + 16 : 56,
    paddingBottom: 48,
    paddingHorizontal: 16,
  },
  header: {
    marginBottom: 16,
  },
  title: {
    fontSize: 24,
    fontWeight: '700',
    color: '#0F172A',
  },
  subtitle: {
    marginTop: 4,
    fontSize: 13,
    color: '#475569',
  },
  stageContainer: {
    width: '100%',
    alignSelf: 'center',
    backgroundColor: '#E2E8F0',
    borderRadius: 14,
    paddingVertical: 8,
    overflow: 'hidden',
  },
  conveyorContent: {
    paddingVertical: 6,
  },
  stageContainerNarrow: {
    width: '60%',
  },
  card: {
    height: 84,
    backgroundColor: '#FFFFFF',
    borderRadius: 12,
    borderLeftWidth: 4,
    paddingHorizontal: 12,
    paddingVertical: 10,
    justifyContent: 'space-between',
    shadowColor: '#0F172A',
    shadowOpacity: 0.06,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 },
    elevation: 2,
  },
  cardPressed: {
    opacity: 0.78,
  },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  cardTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: '#0F172A',
  },
  cardMeta: {
    fontSize: 11,
    color: '#64748B',
  },
  emptyBox: {
    height: 84,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  emptyText: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
  },
  tapReadout: {
    marginTop: 10,
    marginBottom: 14,
    fontSize: 12,
    color: '#334155',
    fontWeight: '500',
  },
  panel: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 14,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: '#CBD5E1',
  },
  sectionHeader: {
    fontSize: 12,
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: 0.6,
    color: '#64748B',
    marginBottom: 8,
  },
  sectionSpacer: {
    marginTop: 14,
  },
  controlRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 5,
    gap: 8,
  },
  controlLabel: {
    fontSize: 13,
    fontWeight: '600',
    color: '#1E293B',
    minWidth: 78,
  },
  pillGroup: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'flex-end',
    gap: 6,
    flex: 1,
  },
  pill: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
  },
  pillActive: {
    backgroundColor: '#0F172A',
  },
  pillText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#334155',
  },
  pillTextActive: {
    color: '#FFFFFF',
  },
  secondarySection: {
    marginTop: 18,
  },
  tickerViewport: {
    backgroundColor: '#0F172A',
    borderRadius: 10,
    paddingVertical: 10,
  },
  tickerPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
    backgroundColor: '#1E293B',
  },
  tickerPillText: {
    fontSize: 12,
    fontWeight: '600',
    color: '#E2E8F0',
  },
});
