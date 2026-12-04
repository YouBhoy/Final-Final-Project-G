import { useMemo, useRef } from 'react';
import {
  Animated,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { borderRadius, fontSize, forestColors, spacing } from '@spartan-g/shared-ui';
import { ForestTree } from './ForestTree';
import { formatLongDate, formatTime, type ForestCheckIn } from './forestUtils';
import { SPECIES_LABEL } from './forestLayout';
import { useSensitiveCapture } from '../../../../security/ScreenCaptureBoundary';

// ─── TreeDetailSheet ───────────────────────────────────────────────────────
// Bottom sheet shown when a tree is tapped: date, time, place, streak info and
// a shortcut to the student's results screen. Deliberately free of any score,
// risk value, or unavailable note backend.

interface TreeDetailSheetProps {
  checkIn: ForestCheckIn | null;
  /** Place label for the check-in (campus label or a neutral fallback). */
  placeName: string;
  onClose: () => void;
  onViewResults: () => void;
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <View style={styles.detailRow}>
      <Text style={styles.detailLabel}>{label}</Text>
      <Text style={styles.detailValue}>{value}</Text>
    </View>
  );
}

export function TreeDetailSheet({
  checkIn,
  placeName,
  onClose,
  onViewResults,
}: TreeDetailSheetProps) {
  const captureReady = useSensitiveCapture(!!checkIn);

  // The sheet preview never sways — a single static frame is all it needs.
  const staticWind = useRef(new Animated.Value(0)).current;

  const streakLabel = useMemo(() => {
    if (!checkIn) return '';
    if (checkIn.milestone === 1) return 'Your very first check-in';
    if (checkIn.milestone) return `Milestone — ${checkIn.milestone} check-ins`;
    if (!checkIn.healthy) return 'Streak restarted here';
    if (checkIn.streakDay > 1) return `${checkIn.streakDay} days in a row`;
    return 'Streak of 1 day';
  }, [checkIn]);

  return (
    <Modal
      visible={!!checkIn && captureReady}
      transparent
      animationType="slide"
      onRequestClose={onClose}
      statusBarTranslucent
    >
      <Pressable style={styles.backdrop} onPress={onClose} accessibilityLabel="Close details" />
      {checkIn && (
        <View style={styles.sheet}>
          <View style={styles.grabber} />
          <View style={styles.headerRow}>
            <View style={styles.previewWrap}>
              <ForestTree
                checkIn={checkIn}
                wind={staticWind}
                reducedMotion
                onPress={() => undefined}
                x={0}
                y={0}
                row={0}
                col={0}
                previewHeight={64}
              />
            </View>
            <View style={styles.headerText}>
              <Text style={styles.title}>{SPECIES_LABEL[checkIn.species]}</Text>
              <Text style={styles.subtitle}>
                {checkIn.milestone ? 'Milestone tree' : 'Check-in tree'}
              </Text>
            </View>
          </View>

          <Row label="Date" value={formatLongDate(checkIn.date)} />
          <Row label="Time" value={formatTime(checkIn.date)} />
          <Row label="Place" value={placeName} />
          <Row label="Streak" value={streakLabel} />
          <Row label="Check-in" value={checkIn.instrumentsLabel} />
          {checkIn.minutes > 0 && <Row label="Time spent" value={`${checkIn.minutes} min`} />}

          <View style={styles.noteSection}>
            <Text style={styles.noteText}>
              Tree names and notes are unavailable in this read-only build.
            </Text>
          </View>

          <TouchableOpacity
            onPress={onViewResults}
            style={styles.primaryButton}
            accessibilityRole="button"
          >
            <Text style={styles.primaryButtonText}>View my results</Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={onClose} style={styles.closeButton} accessibilityRole="button">
            <Text style={styles.closeButtonText}>Close</Text>
          </TouchableOpacity>
        </View>
      )}
    </Modal>
  );
}


const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: forestColors.scrim },
  sheet: {
    backgroundColor: forestColors.bgDeep,
    borderTopLeftRadius: borderRadius.xl,
    borderTopRightRadius: borderRadius.xl,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderColor: forestColors.surfaceBorder,
    padding: spacing.md,
    paddingBottom: spacing.xl,
    gap: spacing.xs,
  },
  grabber: {
    alignSelf: 'center',
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: forestColors.surfaceBorder,
    marginBottom: spacing.sm,
  },
  headerRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  previewWrap: { width: 64, height: 72, alignItems: 'center', justifyContent: 'flex-end' },
  headerText: { flex: 1 },
  title: { color: forestColors.text, fontSize: fontSize.lg, fontWeight: '700' },
  subtitle: { color: forestColors.textMuted, fontSize: fontSize.xs, marginTop: 2 },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: spacing.md,
    paddingVertical: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: forestColors.surfaceBorder,
  },
  detailLabel: { color: forestColors.textMuted, fontSize: fontSize.sm },
  detailValue: {
    color: forestColors.text,
    fontSize: fontSize.sm,
    fontWeight: '600',
    flexShrink: 1,
    textAlign: 'right',
  },
  noteSection: { marginTop: spacing.sm, gap: spacing.xs },
  noteText: { color: forestColors.textMuted, fontSize: fontSize.xs },
  primaryButton: {
    marginTop: spacing.md,
    backgroundColor: forestColors.chipActive,
    borderRadius: borderRadius.lg,
    paddingVertical: spacing.sm,
    alignItems: 'center',
  },
  primaryButtonText: { color: forestColors.text, fontSize: fontSize.sm, fontWeight: '700' },
  closeButton: { paddingVertical: spacing.sm, alignItems: 'center' },
  closeButtonText: { color: forestColors.textMuted, fontSize: fontSize.sm, fontWeight: '600' },
});

