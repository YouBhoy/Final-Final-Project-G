import { useAiSummary } from './useAiSummary';
import { useState, useEffect, useCallback } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  TextInput,
  Alert,
  LayoutAnimation,
  Platform,
  UIManager,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import type { FacilitatorMobileStackParamList } from '@spartan-g/shared-types';
import {
  useAuthStore,
  assessmentOverrideService,
  facilitatorStudentsService,
  facilitatorStudentsErrorMessage,
  isSummaryAiAvailable,
  SUMMARY_RISK_UNAVAILABLE_MESSAGE,
} from '@spartan-g/shared-services';
import type { AssessmentAttemptDocument } from '@spartan-g/shared-types';
import {
  calculatePHQ9Score,
  calculateGAD7Score,
  calculateDASS21Score,
} from '@spartan-g/shared-types';
import type { Timestamp } from 'firebase/firestore';
import { lightColors, palette } from '@spartan-g/shared-ui';
import { Feather } from '@expo/vector-icons';
import { AssessmentOverviewCard } from './AssessmentOverviewCard';
import { V1_FEATURES } from '../../config/v1-features';
import { assessmentDisplay, assessmentDate } from './assessment-overview';
import { FacilitatorHeader, PortalBackground, AcademicArt, PortalCard, portalStyles } from './FacilitatorPageDesign';

// Enable LayoutAnimation on Android
if (Platform.OS === 'android' && UIManager.setLayoutAnimationEnabledExperimental) {
  UIManager.setLayoutAnimationEnabledExperimental(true);
}

type Props = NativeStackScreenProps<FacilitatorMobileStackParamList, 'StudentDetail'>;

// ─── Helpers ──────────────────────────────────────────────────

function formatDate(timestamp: Timestamp | undefined): string {
  return assessmentDate(timestamp);
}

function answersToRecord(attempt: AssessmentAttemptDocument & { id: string }): Record<string, string> {
  return (Array.isArray(attempt.answers) ? attempt.answers : []).reduce<Record<string, string>>((acc, a) => {
    if (!a || typeof a.questionId !== 'string' || typeof a.value !== 'string') return acc;
    acc[a.questionId] = a.value;
    return acc;
  }, {});
}

function getSeverityColor(severity: string): string {
  const lower = severity.toLowerCase();
  if (lower.includes('minimal') || lower.includes('normal')) return '#16A34A';
  if (lower.includes('mild')) return '#D97706';
  if (lower.includes('moderate')) return '#EA580C';
  return '#DC2626';
}

function getSeverityBg(severity: string): string {
  const lower = severity.toLowerCase();
  if (lower.includes('minimal') || lower.includes('normal')) return '#DCFCE7';
  if (lower.includes('mild')) return '#FEF3C7';
  if (lower.includes('moderate')) return '#FFEDD5';
  return '#FEE2E2';
}

function isAttemptCritical(attempt: AssessmentAttemptDocument & { id: string }): boolean {
  return assessmentDisplay(attempt).isCritical;
}

// ─── Types ────────────────────────────────────────────────────

interface AiSummaryScores {
  phqScore: number;
  phqSeverity: string;
  gadScore: number;
  gadSeverity: string;
  dassDepressionScore: number;
  dassDepressionSeverity: string;
  dassAnxietyScore: number;
  dassAnxietySeverity: string;
  dassStressScore: number;
  dassStressSeverity: string;
  overallRiskLevel: string;
  overallRiskScore: number;
}

// ─── Score Card Component ─────────────────────────────────────

interface ScoreCardProps {
  title: string;
  score: number;
  maxScore: number;
  severity: string;
  isCritical: boolean;
  subRows?: { label: string; score: number; maxScore: number; severity: string; isCritical: boolean }[];
}

function ScoreCard({ title, score, maxScore, severity, isCritical, subRows }: ScoreCardProps) {
  return (
    <View style={styles.scoreCard}>
      <View style={styles.scoreCardHeader}>
        <Text style={styles.scoreCardTitle}>{title}</Text>
        {isCritical && (
          <View style={styles.criticalBadge}>
            <Text style={styles.criticalBadgeText}>⚠ Critical</Text>
          </View>
        )}
      </View>

      {subRows ? (
        <View style={styles.subRowsList}>
          {subRows.map((row, i) => (
            <View key={i} style={styles.subRow}>
              <Text style={styles.subRowLabel}>{row.label}</Text>
              <View style={styles.subRowValue}>
                <Text style={styles.subRowScore}>
                  {row.score} / {row.maxScore}
                </Text>
                <View style={[styles.severityPill, { backgroundColor: getSeverityBg(row.severity) }]}>
                  <Text style={[styles.severityPillText, { color: getSeverityColor(row.severity) }]}>
                    {row.severity}
                  </Text>
                </View>
                {row.isCritical && (
                  <Text style={styles.criticalIcon}>⚠</Text>
                )}
              </View>
            </View>
          ))}
        </View>
      ) : (
        <View style={styles.scoreRow}>
          <Text style={styles.scoreValue}>
            <Text style={styles.scoreNumber}>{score}</Text>
            <Text style={styles.scoreMax}> / {maxScore}</Text>
          </Text>
          <View style={[styles.severityPill, { backgroundColor: getSeverityBg(severity) }]}>
            <Text style={[styles.severityPillText, { color: getSeverityColor(severity) }]}>
              {severity}
            </Text>
          </View>
        </View>
      )}
    </View>
  );
}

// ─── AI Summary Card Component ────────────────────────────────

const geminiKeyPresent = V1_FEATURES.aiSummaries && isSummaryAiAvailable();

function AiSummaryCard({ attempt, scores, assessmentTitle }: { attempt: AssessmentAttemptDocument & { id: string }; scores: AiSummaryScores; assessmentTitle?: string | null }) {
  const { summary, isLoading, hasError, errorMessage, riskUnavailable, loadSummary } = useAiSummary(attempt, scores);

  if (!geminiKeyPresent) return <AssessmentOverviewCard attempt={attempt} title={assessmentTitle} />;

  if (riskUnavailable) {
    return (
      <View style={styles.aiSummaryCard}>
        <View style={styles.aiSummaryHeader}><Text style={styles.aiSummaryTitle}>Risk summary unavailable</Text></View>
        <Text style={styles.aiSummaryErrorText}>{SUMMARY_RISK_UNAVAILABLE_MESSAGE}</Text>
      </View>
    );
  }

  if (isLoading) {
    return (
      <View style={styles.aiSummaryCard}>
        <View style={styles.aiSummaryHeader}>
          <Text style={styles.aiSummaryIcon}>🤖</Text>
          <Text style={styles.aiSummaryTitle}>AI-Generated Summary</Text>
        </View>
        <ActivityIndicator size="small" color={lightColors.primary} />
      </View>
    );
  }

  if (hasError && !summary) {
    return (
      <View style={styles.aiSummaryCard}>
        <View style={styles.aiSummaryHeader}>
          <Text style={styles.aiSummaryIcon}>🤖</Text>
          <Text style={styles.aiSummaryTitle}>AI-Generated Summary</Text>
        </View>
        {errorMessage && (
          <Text style={styles.aiSummaryErrorText}>{errorMessage}</Text>
        )}
        <TouchableOpacity onPress={() => loadSummary(true)} style={styles.generateButton}>
          <Text style={styles.generateButtonText}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.aiSummaryCard}>
      <View style={styles.aiSummaryHeader}>
        <Text style={styles.aiSummaryIcon}>🤖</Text>
        <Text style={styles.aiSummaryTitle}>AI-Generated Summary</Text>
        <TouchableOpacity onPress={() => loadSummary(true)} style={styles.regenerateButton}>
          <Text style={styles.regenerateButtonText}>Regenerate</Text>
        </TouchableOpacity>
      </View>
      <Text style={styles.aiSummaryText}>{summary}</Text>
      <Text style={styles.aiSummaryDisclaimer}>
        This summary is AI-generated and is not a clinical diagnosis. It is a communication aid based on the computed scores above.
      </Text>
    </View>
  );
}

// ─── Attempt Dropdown Row Component ──────────────────────────

interface AttemptDropdownRowProps {
  attempt: AssessmentAttemptDocument & { id: string };
  assessmentTitle?: string | null;
  isExpanded: boolean;
  isResultExpanded: boolean;
  isSummaryExpanded: boolean;
  onToggle: () => void;
  onToggleResult: () => void;
  onToggleSummary: () => void;
}

function AttemptDropdownRow({
  attempt,
  assessmentTitle,
  isExpanded,
  isResultExpanded,
  isSummaryExpanded,
  onToggle,
  onToggleResult,
  onToggleSummary,
}: AttemptDropdownRowProps) {
  const answers = answersToRecord(attempt);
  const phqResult = calculatePHQ9Score(answers);
  const gadResult = calculateGAD7Score(answers);
  const dassResult = calculateDASS21Score(answers);
  const available = assessmentDisplay(attempt);
  const isAnyCritical = available.isCritical;
  const recordedRisk = available.riskAvailable ? attempt.overallRiskLevel : null;

  const aiScores: AiSummaryScores = {
    phqScore: phqResult.score,
    phqSeverity: phqResult.severity,
    gadScore: gadResult.score,
    gadSeverity: gadResult.severity,
    dassDepressionScore: dassResult.depression.score,
    dassDepressionSeverity: dassResult.depression.severity,
    dassAnxietyScore: dassResult.anxiety.score,
    dassAnxietySeverity: dassResult.anxiety.severity,
    dassStressScore: dassResult.stress.score,
    dassStressSeverity: dassResult.stress.severity,
    overallRiskLevel: attempt.overallRiskLevel ?? 'unknown',
    overallRiskScore: attempt.overallRiskScore ?? 0,
  };

  return (
    <View style={styles.attemptDropdownCard}>
      {/* Level 1 — Attempt Header */}
      <TouchableOpacity
        onPress={onToggle}
        style={styles.attemptHeader}
        activeOpacity={0.7}
      >
        <View style={styles.attemptHeaderLeft}>
          <View style={styles.attemptHeaderTextBlock}>
            <Text style={styles.attemptHeaderTitle}>
              Attempt #{attempt.attemptNumber}
            </Text>
            <Text style={styles.attemptHeaderDate}>
              Submitted: {formatDate(attempt.submittedAt)}
            </Text>
          </View>
          <View style={[styles.attemptCriticalBadge, { backgroundColor: recordedRisk === 'critical' || recordedRisk === 'high' ? '#FDE2E5' : '#EFF2F7' }]}><Text style={[styles.attemptCriticalBadgeText, {color: recordedRisk === 'critical' || recordedRisk === 'high' ? '#A51C31' : '#596980'}]}>{recordedRisk ? recordedRisk.charAt(0).toUpperCase() + recordedRisk.slice(1) : 'UNKNOWN / unavailable'}</Text></View>
        </View>
        <View style={[styles.chevronContainer, isExpanded && styles.chevronRotated]}>
          <Feather name="chevron-down" size={22} color={lightColors.textSecondary} />
        </View>
      </TouchableOpacity>

      {/* Level 2 — Sub-dropdowns (visible when Level 1 is expanded) */}
      {isExpanded && (
        <View style={styles.level2Container}>
          {/* ── Assessment Result Sub-dropdown ── */}
          <View style={styles.level2Section}>
            <TouchableOpacity
              onPress={onToggleResult}
              style={styles.level2Header}
              activeOpacity={0.7}
            >
              <View style={styles.level2HeaderLeft}>
                <Feather name="clipboard" size={16} color={lightColors.primary} />
                <Text style={styles.level2HeaderText}>Assessment Result</Text>
              </View>
              <View style={[styles.chevronContainer, isResultExpanded && styles.chevronRotated]}>
                <Feather name="chevron-down" size={18} color={lightColors.textMuted} />
              </View>
            </TouchableOpacity>

            {isResultExpanded && (
              <View style={styles.level2Content}>
                <View style={styles.scoresGrid}>
                  {available.phq && <ScoreCard
                    title="PHQ-9 — Patient Health Questionnaire"
                    score={phqResult.score}
                    maxScore={27}
                    severity={phqResult.severity}
                    isCritical={phqResult.isCritical}
                  />}
                  {available.gad && <ScoreCard
                    title="GAD-7 — Generalized Anxiety Disorder"
                    score={gadResult.score}
                    maxScore={21}
                    severity={gadResult.severity}
                    isCritical={gadResult.isCritical}
                  />}
                  {available.dass && <ScoreCard
                    title="DASS-21 — Depression, Anxiety & Stress Scale"
                    score={0}
                    maxScore={0}
                    severity=""
                    isCritical={false}
                    subRows={[
                      {
                        label: 'Depression',
                        score: dassResult.depression.score,
                        maxScore: 42,
                        severity: dassResult.depression.severity,
                        isCritical: dassResult.depression.isCritical,
                      },
                      {
                        label: 'Anxiety',
                        score: dassResult.anxiety.score,
                        maxScore: 42,
                        severity: dassResult.anxiety.severity,
                        isCritical: dassResult.anxiety.isCritical,
                      },
                      {
                        label: 'Stress',
                        score: dassResult.stress.score,
                        maxScore: 42,
                        severity: dassResult.stress.severity,
                        isCritical: dassResult.stress.isCritical,
                      },
                    ]}
                  />}
                  {!available.phq && !available.gad && !available.dass && <Text>Instrument scores unavailable: complete, valid answers were not recorded.</Text>}
                </View>
              </View>
            )}
          </View>

          {/* ── AI-Generated Summary Sub-dropdown ── */}
          <View style={styles.level2Section}>
            <TouchableOpacity
              onPress={onToggleSummary}
              style={styles.level2Header}
              activeOpacity={0.7}
            >
              <View style={styles.level2HeaderLeft}>
                <Feather name="cpu" size={16} color={lightColors.primary} />
                <Text style={styles.level2HeaderText}>{geminiKeyPresent ? 'AI-Generated Summary' : 'Assessment Overview'}</Text>
              </View>
              <View style={[styles.chevronContainer, isSummaryExpanded && styles.chevronRotated]}>
                <Feather name="chevron-down" size={18} color={lightColors.textMuted} />
              </View>
            </TouchableOpacity>

            {isSummaryExpanded && (
              <View style={styles.level2Content}>
                <AiSummaryCard attempt={attempt} scores={aiScores} assessmentTitle={assessmentTitle} />
              </View>
            )}
          </View>
        </View>
      )}
    </View>
  );
}

// ─── Main Screen Component ────────────────────────────────────

export function StudentDetailScreen({ route, navigation }: Props) {
  const { assessmentId, studentId } = route.params;
  const session = useAuthStore((s) => s.session);
  const authStatus = useAuthStore(s => s.status);
  const [dataOwner, setDataOwner] = useState<typeof session>(null);
  const context = studentId + '\0' + assessmentId;
  const [loadedContext, setLoadedContext] = useState('');
  const [settingsAvailable, setSettingsAvailable] = useState(false);
  const [settingsWarning, setSettingsWarning] = useState<string | null>(null);

  // ─── Override section state ────────────────────────────────
  const [studentName, setStudentName] = useState('Student');
  const [assessmentTitle, setAssessmentTitle] = useState('Assessment');
  const [attemptCount, setAttemptCount] = useState(0);
  const [defaultMaxAttempts, setDefaultMaxAttempts] = useState(1);
  const [overrideValue, setOverrideValue] = useState<number>(1);
  const [reason, setReason] = useState('');
  const [isSaving, setIsSaving] = useState(false);

  // ─── Scores section state ──────────────────────────────────
  const [attempts, setAttempts] = useState<(AssessmentAttemptDocument & { id: string })[]>([]);
  const [scoresLoading, setScoresLoading] = useState(true);
  const [scoresError, setScoresError] = useState<string | null>(null);

  // ─── Dropdown expand/collapse state ────────────────────────
  // Level 1: which attempt rows are expanded (keyed by attempt.id)
  const [expandedAttempts, setExpandedAttempts] = useState<Set<string>>(new Set());
  // Level 2: which attempts have their "Assessment Result" sub-dropdown open
  const [expandedResults, setExpandedResults] = useState<Set<string>>(new Set());
  // Level 2: which attempts have their "AI-Generated Summary" sub-dropdown open
  const [expandedSummaries, setExpandedSummaries] = useState<Set<string>>(new Set());

  // ─── General loading ───────────────────────────────────────
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const current = () => !cancelled && useAuthStore.getState().session === session && useAuthStore.getState().status === 'authenticated';
    async function load() {
      setIsLoading(true); setError(null); setDataOwner(null); setAttempts([]); setSettingsAvailable(false); setSettingsWarning(null); setScoresError(null); setScoresLoading(true);
      setExpandedAttempts(new Set()); setExpandedResults(new Set()); setExpandedSummaries(new Set());
      try {
        if (!session || authStatus !== 'authenticated' || !['facilitator', 'super_admin'].includes(session.role)) throw new Error('Staff permission required');
        const history = await facilitatorStudentsService.getStudentHistory(studentId, assessmentId);
        if (!current()) return;
        setAttempts(history.attempts); setAttemptCount(history.attempts.length);
        setStudentName('Student ' + studentId.slice(-4));
        const metadata = history.metadata[assessmentId];
        setAssessmentTitle(metadata?.title || 'Assessment name unavailable');
        if (history.attempts.length) setExpandedAttempts(new Set([history.attempts[0].id]));
        if (metadata?.maxAttempts) {
          setDefaultMaxAttempts(metadata.maxAttempts); setOverrideValue(metadata.maxAttempts); setReason('');
          try {
            const override = await assessmentOverrideService.getOverride(assessmentId, studentId);
            if (!current()) return;
            if (override) {
              if (override.studentId !== studentId || override.assessmentId !== assessmentId) throw new Error('Unverified override identity');
              setOverrideValue(override.maxAttemptsOverride); setReason(override.reason ?? '');
            }
            setSettingsAvailable(true);
          } catch { if (current()) setSettingsWarning('Attempt-limit settings are unavailable. Authorized assessment history remains available below.'); }
        } else setSettingsWarning('Assessment settings are unavailable. Authorized assessment history remains available below.');
      } catch (err) { if (current()) setError(facilitatorStudentsErrorMessage(err)); }
      finally { if (current()) { setLoadedContext(context); setDataOwner(session); setIsLoading(false); setScoresLoading(false); } }
    }
    void load();
    return () => { cancelled = true; };
  }, [assessmentId, studentId, session, authStatus, context]);

  // ─── Dropdown toggle handlers with LayoutAnimation ─────────

  const toggleAttempt = useCallback((attemptId: string) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpandedAttempts((prev) => {
      const next = new Set(prev);
      if (next.has(attemptId)) {
        next.delete(attemptId);
      } else {
        next.add(attemptId);
      }
      return next;
    });
  }, []);

  const toggleResult = useCallback((attemptId: string) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpandedResults((prev) => {
      const next = new Set(prev);
      if (next.has(attemptId)) {
        next.delete(attemptId);
      } else {
        next.add(attemptId);
      }
      return next;
    });
  }, []);

  const toggleSummary = useCallback((attemptId: string) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut);
    setExpandedSummaries((prev) => {
      const next = new Set(prev);
      if (next.has(attemptId)) {
        next.delete(attemptId);
      } else {
        next.add(attemptId);
      }
      return next;
    });
  }, []);

  // ─── Stepper handlers ──────────────────────────────────────
  const increment = useCallback(() => {
    setOverrideValue((prev) => Math.min(10, prev + 1));
  }, []);

  const decrement = useCallback(() => {
    setOverrideValue((prev) => Math.max(Math.max(1, attemptCount), prev - 1));
  }, [attemptCount]);

  const handleSave = useCallback(async () => {
    if (!V1_FEATURES.mobileOverrideEditor || !session || session.role !== 'super_admin' || dataOwner !== session || loadedContext !== context || !settingsAvailable) {
      Alert.alert('Read-only', 'Attempt-limit changes require an authorized administrator and verified settings.'); return;
    }

    if (overrideValue < attemptCount) {
      Alert.alert(
        'Invalid Value',
        `The student has already used ${attemptCount} attempt${attemptCount !== 1 ? 's' : ''}. The override must allow at least ${attemptCount}.`,
      );
      return;
    }

    try {
      setIsSaving(true);
      await assessmentOverrideService.saveOverride(
        assessmentId,
        studentId,
        overrideValue,
        session.uid,
        reason.trim() || undefined,
      );

      Alert.alert(
        'Override Saved',
        `Student will be allowed up to ${overrideValue} attempt${overrideValue !== 1 ? 's' : ''}. This takes effect immediately.`,
      );
    } catch (err) {
      Alert.alert('Error', err instanceof Error ? err.message : 'Failed to save override');
    } finally {
      setIsSaving(false);
    }
  }, [session, overrideValue, attemptCount, assessmentId, studentId, reason, dataOwner, loadedContext, context, settingsAvailable]);

  // ─── Loading ───────────────────────────────────────────────
  if (authStatus !== 'authenticated' || !session || !['facilitator', 'super_admin'].includes(session.role)) return <View style={styles.centerContainer}><Text>Sign in with an authorized staff account to view student details.</Text></View>;
  if (dataOwner !== session || loadedContext !== context || isLoading) {
    return (
      <View style={styles.centerContainer}>
        <ActivityIndicator size="large" color={lightColors.primary} />
        <Text style={styles.loadingText}>Loading student data...</Text>
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.centerContainer}>
        <View style={styles.errorIcon}>
          <Text style={styles.errorIconText}>!</Text>
        </View>
        <Text style={styles.errorTitle}>Error</Text>
        <Text style={styles.errorMessage}>{error}</Text>
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backButton}>
          <Text style={styles.backButtonText}>Go Back</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const currentEffectiveMax = Math.max(defaultMaxAttempts, overrideValue);

  return (
    <View style={portalStyles.screen}><PortalBackground/><ScrollView style={styles.container} contentContainerStyle={{paddingBottom:128}} keyboardShouldPersistTaps="handled">
      <FacilitatorHeader title="Student Details" subtitle="View student assessment history and results." back={() => navigation.goBack()} />
      <View style={{paddingHorizontal:14,gap:16,marginTop:-14}}>
      {/* ─── Student Header ──────────────────────────────────── */}
      <View style={[styles.studentHeader, portalStyles.card, {backgroundColor:'#FFF6F7',overflow:'hidden'}]}><AcademicArt/>
        <View style={styles.studentAvatar}>
          <Text style={styles.studentAvatarText}>
            {studentName.charAt(0).toUpperCase()}
          </Text>
        </View>
        <View style={styles.studentHeaderInfo}>
          <Text style={styles.studentHeaderName}>{studentName}</Text>
          <Text style={styles.studentHeaderAssessment}>{assessmentTitle}</Text>
        </View>
      </View>

      {/* ════════════════════════════════════════════════════════ */}
      {/* SECTION 1: Adjust Attempts                             */}
      {/* ════════════════════════════════════════════════════════ */}
      <PortalCard>
      <View style={styles.sectionHeader}>
        <Feather name="sliders" size={18} color={lightColors.primary} />
        <Text style={styles.sectionTitle}>Adjust Attempts</Text>
      </View>

      {settingsAvailable && session.role === 'super_admin' && V1_FEATURES.mobileOverrideEditor ? <>
      {/* Current stats card */}
      <View style={styles.statsCard}>
        <View style={styles.statRow}>
          <Text style={styles.statLabel}>Attempts Used</Text>
          <Text style={styles.statValue}>{attemptCount}</Text>
        </View>
        <View style={styles.statDivider} />
        <View style={styles.statRow}>
          <Text style={styles.statLabel}>Default Max</Text>
          <Text style={styles.statValue}>{defaultMaxAttempts}</Text>
        </View>
        {overrideValue !== defaultMaxAttempts && (
          <>
            <View style={styles.statDivider} />
            <View style={styles.statRow}>
              <Text style={[styles.statLabel, { color: lightColors.warningText }]}>Override Max</Text>
              <Text style={[styles.statValue, { color: lightColors.warningText }]}>{overrideValue}</Text>
            </View>
          </>
        )}
      </View>

      {/* Stepper card */}
      <View style={styles.stepperCard}>
        <Text style={styles.stepperTitle}>Allowed Attempts</Text>
        <Text style={styles.stepperSubtitle}>
          Set the maximum number of attempts this student is allowed.
        </Text>
        <View style={styles.stepperRow}>
          <TouchableOpacity
            onPress={decrement}
            style={[styles.stepperButton, overrideValue <= Math.max(1, attemptCount) && styles.stepperButtonDisabled]}
            disabled={overrideValue <= Math.max(1, attemptCount)}
            activeOpacity={0.7}
          >
            <Feather
              name="minus"
              size={28}
              color={overrideValue <= Math.max(1, attemptCount) ? lightColors.textMuted : '#FFFFFF'}
            />
          </TouchableOpacity>
          <View style={styles.stepperValueContainer}>
            <Text style={styles.stepperValue}>{overrideValue}</Text>
          </View>
          <TouchableOpacity
            onPress={increment}
            style={[styles.stepperButton, overrideValue >= 10 && styles.stepperButtonDisabled]}
            disabled={overrideValue >= 10}
            activeOpacity={0.7}
          >
            <Feather
              name="plus"
              size={28}
              color={overrideValue >= 10 ? lightColors.textMuted : '#FFFFFF'}
            />
          </TouchableOpacity>
        </View>
        {overrideValue < attemptCount && (
          <Text style={styles.warningText}>
            Must be at least {attemptCount} to allow existing attempts.
          </Text>
        )}
      </View>

      {/* Reason field */}
      <View style={styles.reasonCard}>
        <Text style={styles.reasonLabel}>Reason (optional)</Text>
        <TextInput
          style={styles.reasonInput}
          value={reason}
          onChangeText={setReason}
          placeholder="e.g. Technical issue during assessment"
          placeholderTextColor={lightColors.textMuted}
          multiline
          numberOfLines={3}
          textAlignVertical="top"
        />
      </View>

      {/* Save button */}
      <TouchableOpacity
        onPress={handleSave}
        style={[styles.saveButton, isSaving && styles.saveButtonDisabled]}
        disabled={isSaving}
        activeOpacity={0.8}
      >
        {isSaving ? (
          <ActivityIndicator size="small" color="#FFFFFF" />
        ) : (
          <>
            <Feather name="check-circle" size={20} color="#FFFFFF" />
            <Text style={styles.saveButtonText}>Save Override</Text>
          </>
        )}
      </TouchableOpacity>

      {/* Info note */}
      <View style={styles.infoCard}>
        <Feather name="info" size={16} color={lightColors.info} />
        <Text style={styles.infoText}>
          Changes take effect immediately. Students will be able to retry up to the new limit.
        </Text>
      </View>

      </> : <View style={styles.infoCard}><Text style={styles.infoText}>{settingsWarning || (V1_FEATURES.mobileOverrideEditor ? 'Attempt-limit changes are administrator-only. Student assessment history is available below.' : 'Attempt-limit editing is unavailable in this mobile version. Student assessment history remains available below.')}</Text></View>}

      {/* ════════════════════════════════════════════════════════ */}
      </PortalCard>
      {/* SECTION 2: Assessment Results                           */}
      {/* ════════════════════════════════════════════════════════ */}
      <View style={styles.sectionDivider} />

      <View style={styles.sectionHeader}>
        <Feather name="clipboard" size={18} color={lightColors.primary} />
        <Text style={styles.sectionTitle}>Assessment Results</Text>
      </View>

      {scoresLoading ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator size="small" color={lightColors.primary} />
        </View>
      ) : scoresError ? (
        <View style={styles.errorBanner}>
          <Text style={styles.errorBannerText}>{scoresError}</Text>
        </View>
      ) : attempts.length === 0 ? (
        <View style={styles.emptyCard}>
          <Text style={styles.emptyTitle}>No assessment data</Text>
          <Text style={styles.emptyDescription}>
            No submitted or graded attempts for this assessment are available to display.
          </Text>
        </View>
      ) : (
        <View style={styles.attemptsList}>
          {attempts.map((attempt) => (
            <AttemptDropdownRow
              key={attempt.id}
              attempt={attempt}
              assessmentTitle={assessmentTitle}
              isExpanded={expandedAttempts.has(attempt.id)}
              isResultExpanded={expandedResults.has(attempt.id)}
              isSummaryExpanded={expandedSummaries.has(attempt.id)}
              onToggle={() => toggleAttempt(attempt.id)}
              onToggleResult={() => toggleResult(attempt.id)}
              onToggleSummary={() => toggleSummary(attempt.id)}
            />
          ))}
        </View>
      )}
      </View></ScrollView></View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#FFF9FA',
  },
  contentContainer: {
    padding: 16,
    gap: 16,
    paddingBottom: 40,
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: lightColors.background,
    padding: 24,
    gap: 12,
  },
  loadingText: {
    fontSize: 14,
    color: lightColors.textSecondary,
    marginTop: 8,
  },
  errorIcon: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorIconText: {
    fontSize: 28,
    fontWeight: '700',
    color: lightColors.error,
  },
  errorTitle: {
    fontSize: 20,
    fontWeight: '700',
    color: lightColors.text,
    marginTop: 8,
  },
  errorMessage: {
    fontSize: 14,
    color: lightColors.textSecondary,
    textAlign: 'center',
    lineHeight: 20,
  },
  backButton: {
    backgroundColor: lightColors.primary,
    borderRadius: 10,
    paddingHorizontal: 24,
    paddingVertical: 14,
    marginTop: 8,
    minHeight: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  backButtonText: {
    fontSize: 15,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  // Student header
  studentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 16,
    backgroundColor: lightColors.surface,
    borderRadius: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  studentAvatar: {
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: lightColors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  studentAvatarText: {
    fontSize: 24,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  studentHeaderInfo: {
    flex: 1,
  },
  studentHeaderName: {
    fontSize: 18,
    fontWeight: '700',
    color: lightColors.text,
  },
  studentHeaderAssessment: {
    fontSize: 13,
    color: lightColors.textSecondary,
    marginTop: 2,
  },
  // Section headers
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 4,
  },
  sectionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: lightColors.text,
  },
  sectionDivider: {
    height: 1,
    backgroundColor: lightColors.border,
    marginVertical: 4,
  },
  // Stats card
  statsCard: {
    backgroundColor: lightColors.surface,
    borderRadius: 14,
    padding: 16,
    gap: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  statRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  statLabel: {
    fontSize: 14,
    fontWeight: '500',
    color: lightColors.textSecondary,
  },
  statValue: {
    fontSize: 18,
    fontWeight: '700',
    color: lightColors.text,
  },
  statDivider: {
    height: 1,
    backgroundColor: lightColors.border,
  },
  // Stepper
  stepperCard: {
    backgroundColor: lightColors.surface,
    borderRadius: 14,
    padding: 20,
    alignItems: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  stepperTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: lightColors.text,
    marginBottom: 4,
  },
  stepperSubtitle: {
    fontSize: 12,
    color: lightColors.textSecondary,
    textAlign: 'center',
    marginBottom: 20,
    lineHeight: 16,
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  stepperButton: {
    width: 64,
    height: 64,
    borderRadius: 32,
    backgroundColor: lightColors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperButtonDisabled: {
    backgroundColor: lightColors.border,
  },
  stepperValueContainer: {
    minWidth: 80,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperValue: {
    fontSize: 36,
    fontWeight: '700',
    color: lightColors.text,
  },
  warningText: {
    fontSize: 12,
    color: lightColors.error,
    marginTop: 8,
  },
  // Reason
  reasonCard: {
    backgroundColor: lightColors.surface,
    borderRadius: 14,
    padding: 16,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.06,
    shadowRadius: 4,
    elevation: 2,
  },
  reasonLabel: {
    fontSize: 14,
    fontWeight: '600',
    color: lightColors.text,
    marginBottom: 8,
  },
  reasonInput: {
    backgroundColor: lightColors.background,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: lightColors.border,
    padding: 14,
    fontSize: 14,
    color: lightColors.text,
    minHeight: 80,
  },
  // Save
  saveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: palette.spartanRed,
    borderRadius: 14,
    paddingVertical: 18,
    gap: 8,
    minHeight: 60,
  },
  saveButtonDisabled: {
    opacity: 0.6,
  },
  saveButtonText: {
    fontSize: 18,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  // Info
  infoCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: lightColors.infoBackground,
    borderRadius: 10,
    padding: 12,
  },
  infoText: {
    flex: 1,
    fontSize: 12,
    color: lightColors.infoText,
    lineHeight: 16,
  },
  // Scores section
  errorBanner: {
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FECACA',
    borderRadius: 8,
    padding: 10,
  },
  errorBannerText: {
    fontSize: 13,
    color: '#B91C1C',
  },
  emptyCard: {
    borderWidth: 2,
    borderColor: lightColors.border,
    borderStyle: 'dashed',
    borderRadius: 12,
    backgroundColor: lightColors.surface,
    padding: 32,
    alignItems: 'center',
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: lightColors.text,
    marginBottom: 4,
  },
  emptyDescription: {
    fontSize: 13,
    color: lightColors.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
  },
  attemptsList: {
    gap: 12,
  },
  // ─── Attempt Dropdown Styles ───────────────────────────────
  attemptDropdownCard: {
    backgroundColor: lightColors.surface,
    borderWidth: 1,
    borderColor: lightColors.border,
    borderRadius: 22,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.05,
    shadowRadius: 3,
    elevation: 2,
  },
  attemptHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 14,
    paddingHorizontal: 16,
    minHeight: 56,
  },
  attemptHeaderLeft: {
    flexWrap: 'wrap',
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  attemptHeaderTextBlock: {
    flex: 1,
  },
  attemptHeaderTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: lightColors.text,
  },
  attemptHeaderDate: {
    fontSize: 12,
    color: lightColors.textSecondary,
    marginTop: 2,
  },
  attemptCriticalBadge: {
    backgroundColor: '#FEE2E2',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  attemptCriticalBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#DC2626',
  },
  chevronContainer: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginLeft: 8,
  },
  chevronRotated: {
    transform: [{ rotate: '180deg' }],
  },
  // Level 2 container
  level2Container: {
    borderTopWidth: 1,
    borderTopColor: lightColors.border,
    paddingHorizontal: 12,
    paddingVertical: 8,
    gap: 8,
    backgroundColor: lightColors.neutralBackground,
  },
  level2Section: {
    backgroundColor: lightColors.surface,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: lightColors.border,
  },
  level2Header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 14,
    minHeight: 48,
  },
  level2HeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  level2HeaderText: {
    fontSize: 14,
    fontWeight: '600',
    color: lightColors.text,
  },
  level2Content: {
    borderTopWidth: 1,
    borderTopColor: lightColors.border,
    padding: 12,
  },
  // Score card styles (replicated from FacilitatorStudentsScreen)
  scoresGrid: {
    gap: 12,
  },
  scoreCard: {
    backgroundColor: lightColors.surface,
    borderWidth: 1,
    borderColor: lightColors.border,
    borderRadius: 10,
    padding: 12,
  },
  scoreCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  scoreCardTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: lightColors.text,
    flex: 1,
  },
  criticalBadge: {
    backgroundColor: '#FEE2E2',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  criticalBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#DC2626',
  },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  scoreValue: {},
  scoreNumber: {
    fontSize: 22,
    fontWeight: '700',
    color: lightColors.text,
  },
  scoreMax: {
    fontSize: 14,
    color: lightColors.textSecondary,
  },
  severityPill: {
    borderRadius: 6,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  severityPillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  subRowsList: {
    gap: 8,
  },
  subRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  subRowLabel: {
    fontSize: 13,
    color: lightColors.textSecondary,
    flex: 1,
  },
  subRowValue: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  subRowScore: {
    fontSize: 14,
    fontWeight: '600',
    color: lightColors.text,
  },
  criticalIcon: {
    fontSize: 14,
  },
  // AI Summary card styles (replicated from FacilitatorStudentsScreen)
  aiSummaryCard: {
    gap: 10,
  },
  aiSummaryHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  aiSummaryIcon: {
    fontSize: 18,
  },
  aiSummaryTitle: {
    fontSize: 14,
    fontWeight: '600',
    color: lightColors.text,
    flex: 1,
  },
  aiSummaryText: {
    fontSize: 13,
    color: lightColors.text,
    lineHeight: 20,
  },
  aiSummaryDisclaimer: {
    fontSize: 11,
    color: lightColors.textMuted,
    fontStyle: 'italic',
    lineHeight: 16,
  },
  aiSummaryErrorText: {
    fontSize: 12,
    color: lightColors.error,
    lineHeight: 16,
  },
  generateButton: {
    backgroundColor: lightColors.primary,
    borderRadius: 17,
    paddingVertical: 10,
    paddingHorizontal: 16,
    alignSelf: 'flex-start',
    minHeight: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  generateButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  regenerateButton: {
    backgroundColor: lightColors.primary,
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 12,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  regenerateButtonText: {
    fontSize: 12,
    fontWeight: '700',
    color: '#FFFFFF',
  },
});
