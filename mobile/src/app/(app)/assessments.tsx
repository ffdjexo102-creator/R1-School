/**
 * Assessments — the three deterministic cycle windows.
 *
 * Weekly, monthly and yearly cycles are opened, graded and decided by the
 * server (`/api/r1/assessments`): this screen never computes a score, invents a
 * pass mark or decides an advancement. It mirrors the web state machine exactly
 * — overview → running → submitting → result — and keeps the honest branches:
 * a rejected start is a verdict (409 already completed, 404 no questions, 429
 * rate-limited, 503 migration pending), never something to retry silently.
 *
 * Answers carry the same payload the web client sends (option index, boolean,
 * or trimmed free text) plus real response time, because the engine scores and
 * validates progression from those values.
 */

import React, { useCallback, useRef, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import {
  AppText,
  Badge,
  Button,
  Card,
  Divider,
  Icon,
  ProgressBar,
  Screen,
  SectionHeader,
  SkeletonList,
  Spinner,
  StateView,
  TextField,
} from '@/design/components';
import { useTheme } from '@/design/theme';
import { hitTarget, radius, spacing } from '@/design/tokens';
import { useAuth } from '@/lib/auth/AuthProvider';
import { useAsyncData } from '@/lib/hooks/useAsyncData';
import { useI18n, type MessageKey } from '@/lib/i18n/provider';
import { IS_API_ORIGIN_CONFIGURED } from '@/lib/supabase/env';
import { AppError } from '@/lib/api/errors';

import {
  assessmentErrorKey,
  getAssessmentOverview,
  startAssessment,
  submitAssessment,
  type AssessmentCycle,
  type AssessmentResult,
  type ClientQuestion,
  type CycleType,
  type StartedAssessment,
  type SubmittedAnswer,
} from '@/features/assessments/assessment-api';

type Phase = 'overview' | 'running' | 'submitting' | 'result';

interface Notice {
  key: MessageKey;
  values?: Record<string, string | number>;
}

interface CycleMeta {
  label: MessageKey;
  blurb: MessageKey;
  cadence: MessageKey;
}

const CYCLE_META: Record<CycleType, CycleMeta> = {
  weekly: {
    label: 'assessments.weekly',
    blurb: 'assessments.weeklyBlurb',
    cadence: 'assessments.weeklyCadence',
  },
  monthly: {
    label: 'assessments.monthly',
    blurb: 'assessments.monthlyBlurb',
    cadence: 'assessments.monthlyCadence',
  },
  yearly: {
    label: 'assessments.yearly',
    blurb: 'assessments.yearlyBlurb',
    cadence: 'assessments.yearlyCadence',
  },
};

/** A start/submit failure is either a mapped server verdict or a generic one. */
function noticeFor(error: unknown, fallback: MessageKey): Notice {
  return error instanceof AppError
    ? { key: assessmentErrorKey(error) }
    : { key: fallback };
}

export default function AssessmentsScreen() {
  const { t, formatNumber } = useI18n();
  const theme = useTheme().theme;
  const { user } = useAuth();

  const state = useAsyncData((signal) => getAssessmentOverview(signal), [user?.id], {
    enabled: Boolean(user) && IS_API_ORIGIN_CONFIGURED,
  });
  const reload = state.reload;

  const [phase, setPhase] = useState<Phase>('overview');
  const [started, setStarted] = useState<StartedAssessment | null>(null);
  const [index, setIndex] = useState(0);
  const [answers, setAnswers] = useState<SubmittedAnswer[]>([]);
  const [result, setResult] = useState<AssessmentResult | null>(null);
  const [draft, setDraft] = useState('');
  const [notice, setNotice] = useState<Notice | null>(null);
  const [starting, setStarting] = useState<CycleType | null>(null);
  const questionStartedAt = useRef(0);
  const submittingRef = useRef(false);
  const startingRef = useRef(false);

  const finish = useCallback(
    async (finalAnswers: SubmittedAnswer[]) => {
      if (!started || submittingRef.current) return;
      submittingRef.current = true;
      setPhase('submitting');
      setNotice(null);
      try {
        const outcome = await submitAssessment(started.attemptId, finalAnswers);
        if (!outcome.complete) {
          setNotice({
            key: 'assessments.unanswered',
            values: { remaining: formatNumber(outcome.remaining) },
          });
          setPhase('running');
          return;
        }
        setResult(outcome.result);
        setPhase('result');
        reload();
      } catch (error) {
        setNotice(noticeFor(error, 'assessments.submitFailed'));
        setPhase('running');
      } finally {
        submittingRef.current = false;
      }
    },
    [started, reload, formatNumber],
  );

  const begin = useCallback(
    async (cycleType: CycleType) => {
      if (startingRef.current) return;
      startingRef.current = true;
      setNotice(null);
      setStarting(cycleType);
      try {
        const attempt = await startAssessment(cycleType);
        if (attempt.questions.length === 0) {
          setNotice({ key: 'assessments.noQuestions' });
          return;
        }
        setStarted(attempt);
        setIndex(0);
        setAnswers([]);
        setResult(null);
        setDraft('');
        questionStartedAt.current = Date.now();
        setPhase('running');
      } catch (error) {
        setNotice(noticeFor(error, 'assessments.startFailed'));
      } finally {
        startingRef.current = false;
        setStarting(null);
      }
    },
    [],
  );

  const answer = useCallback(
    (value: unknown) => {
      const question = started?.questions[index];
      if (!question || phase !== 'running') return;

      const next: SubmittedAnswer[] = [
        ...answers.filter((previous) => previous.questionId !== question.id),
        {
          questionId: question.id,
          answer: value,
          responseTimeMs: Math.max(250, Date.now() - questionStartedAt.current),
          attemptsCount: 1,
          confidence: 3,
        },
      ];

      setAnswers(next);
      setNotice(null);

      if (index >= (started?.questions.length ?? 0) - 1) {
        void finish(next);
        return;
      }

      setIndex(index + 1);
      setDraft('');
      questionStartedAt.current = Date.now();
    },
    [started, index, answers, phase, finish],
  );

  const backToOverview = useCallback(() => {
    setPhase('overview');
    setStarted(null);
    setIndex(0);
    setAnswers([]);
    setResult(null);
    setDraft('');
    setNotice(null);
    reload();
  }, [reload]);

  const summary = state.data;
  const domain = summary?.domain ?? null;
  const cycles = summary?.cycles ?? [];

  // ── Honest non-content states ──────────────────────────────────────────────

  if (!IS_API_ORIGIN_CONFIGURED) {
    return (
      <Screen scroll>
        <StateView
          kind="empty"
          title={t('assessments.loadFailed')}
          body={`${t('settings.apiOrigin')}: ${t('settings.apiOriginUnset')}`}
        />
      </Screen>
    );
  }

  if (state.loading && !summary) {
    return (
      <Screen scroll>
        <SkeletonList rows={3} />
      </Screen>
    );
  }

  if (state.error && !summary) {
    return (
      <Screen scroll>
        <StateView
          kind={state.error.kind === 'offline' ? 'offline' : 'error'}
          title={t('assessments.loadFailed')}
          body={t(state.error.messageKey)}
          onRetry={reload}
        />
      </Screen>
    );
  }

  // ── Running / submitting / result ──────────────────────────────────────────

  if (phase !== 'overview' && started) {
    const question = started.questions[index];
    const meta = CYCLE_META[started.cycleType];
    const total = started.questions.length;
    const isLast = index >= total - 1;
    const cycleLabel = t(meta.label);

    if (phase === 'result' && result) {
      const advancement: string[] = [];
      if (result.decision === 'level_up') {
        advancement.push(
          t('assessments.levelUp', {
            from: formatNumber(result.fromLevel),
            to: formatNumber(result.toLevel),
          }),
        );
      }
      if (result.decision === 'stage_up') {
        advancement.push(
          t('assessments.stageUp', {
            stage: formatNumber(result.toStage),
            level: formatNumber(result.toLevel),
          }),
        );
      }
      if (result.xpAwarded != null) advancement.push(t('assessments.xpAwarded'));

      return (
        <Screen scroll>
          <SectionHeader
            title={t('assessments.result')}
            action={
              <AppText variant="caption" tone="faint">
                {t('assessments.correctOf', {
                  correct: formatNumber(result.correct),
                  total: formatNumber(result.total),
                })}
              </AppText>
            }
          />

          <Card style={styles.resultCard}>
            <AppText
              variant="kicker"
              tone={result.passed ? 'success' : 'muted'}
              style={styles.kicker}>
              {(result.passed ? t('assessments.passedTitle') : t('assessments.keepPractising')).toUpperCase()}
            </AppText>
            <AppText variant="metric">{`${formatNumber(result.score)}%`}</AppText>
            <AppText variant="small" tone="muted">
              {t('assessments.autoGraded', {
                correct: formatNumber(result.correct),
                total: formatNumber(result.total),
              })}
              {advancement.length > 0 ? ` · ${advancement.join(' · ')}` : ''}
            </AppText>

            <ProgressBar
              value={result.score}
              label={t('assessments.score')}
              detail={`${formatNumber(result.score)}%`}
              style={styles.resultMeter}
            />

            {result.decision === 'none' && result.reasons.length > 0 ? (
              <>
                <Divider style={styles.resultDivider} />
                <AppText variant="kicker" tone="faint" style={styles.kicker}>
                  {t('assessments.whyNoAdvancement').toUpperCase()}
                </AppText>
                {result.reasons.map((reason) => (
                  <AppText key={reason} variant="small" tone="muted">
                    • {reason}
                  </AppText>
                ))}
              </>
            ) : null}

            <Button
              label={t('assessments.backToAssessments')}
              onPress={backToOverview}
              style={styles.resultAction}
            />
          </Card>
        </Screen>
      );
    }

    if (phase === 'submitting') {
      return (
        <Screen scroll>
          <Card style={styles.stateCard}>
            <Spinner label={t('assessments.grading')} />
          </Card>
        </Screen>
      );
    }

    return (
      <Screen scroll keyboard>
        <SectionHeader
          title={t('assessments.assessment', { cycle: cycleLabel })}
          action={
            <AppText variant="caption" tone="faint">
              {t('assessments.questionOf', {
                current: formatNumber(index + 1),
                total: formatNumber(total),
              })}
            </AppText>
          }
        />

        <ProgressBar
          value={(index / total) * 100}
          detail={started.cycleKey}
          style={styles.questionMeter}
        />

        {notice ? (
          <Card style={[styles.noticeCard, { borderColor: theme.warning }]}>
            <AppText variant="small" tone="warning">
              {t(notice.key, notice.values)}
            </AppText>
          </Card>
        ) : null}

        {question ? (
          <Card style={styles.questionCard}>
            <AppText variant="subheading">{question.prompt}</AppText>
            <QuestionInput
              question={question}
              draft={draft}
              onChangeDraft={setDraft}
              onAnswer={answer}
              nextLabel={isLast ? t('assessments.finish') : t('assessments.next')}
              writtenLabel={t('assessments.writtenAnswer')}
              writtenPlaceholder={t('assessments.writtenPlaceholder')}
            />
          </Card>
        ) : null}
      </Screen>
    );
  }

  // ── Overview — the cycle ledger ────────────────────────────────────────────

  return (
    <Screen scroll refreshing={state.refreshing} onRefresh={reload}>
      <AppText variant="kicker" tone="faint" style={styles.kicker}>
        {t('assessments.kicker').toUpperCase()}
      </AppText>
      <AppText variant="small" tone="muted" style={styles.lede}>
        {t('assessments.lede')}
      </AppText>
      {domain ? (
        <Badge label={domain.name} tone="accent" style={styles.domain} />
      ) : null}

      {notice ? (
        <Card style={[styles.noticeCard, { borderColor: theme.warning }]}>
          <AppText variant="small" tone="warning">
            {t(notice.key, notice.values)}
          </AppText>
        </Card>
      ) : null}

      <SectionHeader
        title={t('assessments.cycles')}
        style={styles.section}
        action={
          <AppText variant="caption" tone="faint">
            {t('assessments.windows', { count: formatNumber(cycles.length) })}
          </AppText>
        }
      />

      {cycles.length === 0 ? (
        <Card>
          <AppText variant="small" tone="muted" align="center">
            {t('assessments.noQuestions')}
          </AppText>
        </Card>
      ) : (
        cycles.map((cycle, cycleIndex) => (
          <CycleCard
            key={cycle.cycleType}
            cycle={cycle}
            position={cycleIndex + 1}
            busy={starting !== null}
            starting={starting === cycle.cycleType}
            onStart={() => void begin(cycle.cycleType)}
          />
        ))
      )}
    </Screen>
  );
}

// ─── Question input ──────────────────────────────────────────────────────────

function QuestionInput({
  question,
  draft,
  onChangeDraft,
  onAnswer,
  nextLabel,
  writtenLabel,
  writtenPlaceholder,
}: {
  question: ClientQuestion;
  draft: string;
  onChangeDraft: (value: string) => void;
  onAnswer: (value: unknown) => void;
  nextLabel: string;
  writtenLabel: string;
  writtenPlaceholder: string;
}) {
  const { t } = useI18n();

  if (question.gradingMode === 'human_review') {
    return (
      <WrittenAnswer
        draft={draft}
        onChangeDraft={onChangeDraft}
        onAnswer={onAnswer}
        nextLabel={nextLabel}
        writtenLabel={writtenLabel}
        writtenPlaceholder={writtenPlaceholder}
      />
    );
  }

  if (question.questionType === 'multiple_choice' && question.options.length > 0) {
    return (
      <View style={styles.choices}>
        {question.options.map((option, optionIndex) => (
          <ChoiceRow
            key={`${question.id}-${optionIndex}`}
            position={optionIndex + 1}
            label={option}
            onPress={() => onAnswer(optionIndex)}
          />
        ))}
      </View>
    );
  }

  if (question.questionType === 'true_false') {
    return (
      <View style={styles.choices}>
        <ChoiceRow position={1} label={t('assessments.true')} onPress={() => onAnswer(true)} />
        <ChoiceRow position={2} label={t('assessments.false')} onPress={() => onAnswer(false)} />
      </View>
    );
  }

  // Any other item type (short answer, essay, code, free text) is written and
  // graded by a person — never auto-graded by this screen.
  return (
    <WrittenAnswer
      draft={draft}
      onChangeDraft={onChangeDraft}
      onAnswer={onAnswer}
      nextLabel={nextLabel}
      writtenLabel={writtenLabel}
      writtenPlaceholder={writtenPlaceholder}
    />
  );
}

function WrittenAnswer({
  draft,
  onChangeDraft,
  onAnswer,
  nextLabel,
  writtenLabel,
  writtenPlaceholder,
}: {
  draft: string;
  onChangeDraft: (value: string) => void;
  onAnswer: (value: unknown) => void;
  nextLabel: string;
  writtenLabel: string;
  writtenPlaceholder: string;
}) {
  const trimmed = draft.trim();
  return (
    <View style={styles.written}>
      <TextField
        label={writtenLabel}
        value={draft}
        onChangeText={(value) => onChangeDraft(value.slice(0, 4000))}
        placeholder={writtenPlaceholder}
        multiline
        maxLength={4000}
      />
      <Button label={nextLabel} disabled={trimmed.length === 0} onPress={() => onAnswer(trimmed)} />
    </View>
  );
}

function ChoiceRow({
  position,
  label,
  onPress,
}: {
  position: number;
  label: string;
  onPress: () => void;
}) {
  const theme = useTheme().theme;
  const { direction } = useI18n();

  return (
    <Pressable
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={label}
      style={({ pressed }) => [
        styles.choiceRow,
        { flexDirection: direction.row, opacity: pressed ? 0.6 : 1 },
      ]}>
      <View style={[styles.choiceIndex, { backgroundColor: theme.surfaceSunken }]}>
        <AppText variant="caption" tone="faint">
          {position}
        </AppText>
      </View>
      <AppText variant="body" style={styles.choiceLabel}>
        {label}
      </AppText>
      <Icon
        name={direction.isRtl ? 'chevron-back' : 'chevron-forward'}
        size={16}
        color={theme.textFaint}
      />
    </Pressable>
  );
}

// ─── Cycle card ──────────────────────────────────────────────────────────────

function CycleCard({
  cycle,
  position,
  busy,
  starting,
  onStart,
}: {
  cycle: AssessmentCycle;
  position: number;
  busy: boolean;
  starting: boolean;
  onStart: () => void;
}) {
  const { t, formatNumber, direction } = useI18n();
  const theme = useTheme().theme;
  const meta = CYCLE_META[cycle.cycleType];
  const label = t(meta.label);
  const isCurrent = cycle.cycleKey === cycle.currentKey || cycle.currentKey === '';
  const done = cycle.status === 'completed' && isCurrent;

  const status = done
    ? `${cycle.passed ? t('assessments.passed') : t('assessments.failed')} · ${formatNumber(cycle.score ?? 0)}%${
        isCurrent ? '' : ` · ${cycle.cycleKey}`
      }`
    : cycle.status === 'open'
      ? t('assessments.inProgress')
      : t('assessments.notTaken', { period: label.toLowerCase() });

  return (
    <Card style={styles.cycleCard}>
      <View style={[styles.cycleHead, { flexDirection: direction.row }]}>
        <View style={[styles.cycleIndex, { backgroundColor: theme.surfaceSunken }]}>
          <AppText variant="caption" tone="faint">
            {position}
          </AppText>
        </View>
        <View style={styles.cycleBody}>
          <View style={[styles.cycleTitleRow, { flexDirection: direction.row }]}>
            <AppText variant="smallStrong">{label}</AppText>
            <AppText variant="caption" tone="faint">
              {t(meta.cadence)}
            </AppText>
          </View>
          <AppText variant="caption" tone="muted">
            {t(meta.blurb)}
          </AppText>
          <AppText
            variant="caption"
            tone={
              done ? (cycle.passed ? 'success' : 'danger') : cycle.status === 'open' ? 'warning' : 'faint'
            }>
            {status}
          </AppText>
        </View>
      </View>

      <Button
        label={done ? t('assessments.completed') : cycle.status === 'open' ? t('assessments.resume') : t('assessments.start')}
        variant={done ? 'secondary' : 'primary'}
        icon={done ? 'checkmark' : 'arrow-forward'}
        disabled={done || busy}
        loading={starting}
        onPress={onStart}
        style={styles.cycleAction}
      />
    </Card>
  );
}

// ─── Styles ──────────────────────────────────────────────────────────────────

const styles = StyleSheet.create({
  kicker: { letterSpacing: 1.4 },
  lede: { marginTop: spacing.sm },
  domain: { marginTop: spacing.md },
  noticeCard: { marginTop: spacing.md },
  section: { marginTop: spacing.xxl, marginBottom: spacing.md },
  cycleCard: { marginBottom: spacing.md, gap: spacing.md },
  cycleHead: { alignItems: 'flex-start', gap: spacing.md },
  cycleIndex: {
    width: 28,
    height: 28,
    borderRadius: radius.sm,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cycleBody: { flex: 1, gap: spacing.xxs },
  cycleTitleRow: { alignItems: 'baseline', gap: spacing.sm, flexWrap: 'wrap' },
  cycleAction: { minHeight: hitTarget.comfortable },
  questionMeter: { marginTop: spacing.lg },
  questionCard: { marginTop: spacing.lg, gap: spacing.lg },
  choices: { gap: spacing.xs },
  choiceRow: {
    alignItems: 'center',
    gap: spacing.md,
    minHeight: hitTarget.comfortable,
    paddingVertical: spacing.sm,
  },
  choiceIndex: {
    width: 28,
    height: 28,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  choiceLabel: { flex: 1 },
  written: { gap: spacing.md },
  resultCard: { marginTop: spacing.lg, gap: spacing.sm },
  resultMeter: { marginTop: spacing.md },
  resultDivider: { marginVertical: spacing.sm },
  resultAction: { marginTop: spacing.md },
  stateCard: { marginTop: spacing.xxl },
});
