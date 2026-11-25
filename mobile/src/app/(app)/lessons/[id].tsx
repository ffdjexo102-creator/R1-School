/**
 * Lesson reader — the native counterpart of the web lesson page.
 *
 * The blueprint is planned lazily and each part is generated on demand by the
 * existing `/api/lessons/blueprint` and `/api/lessons/part` routes, which are
 * idempotent: an already-generated part is returned from the database and is
 * never regenerated. The reader therefore shows exactly what exists and asks
 * before spending an LLM call.
 */

import React, { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, View } from 'react-native';
import { Stack, useLocalSearchParams, useRouter } from 'expo-router';
import * as WebBrowser from 'expo-web-browser';

import {
  AppText,
  Badge,
  Button,
  Card,
  Divider,
  Icon,
  Screen,
  SectionHeader,
  Spinner,
  StateView,
  type IconName,
} from '@/design/components';
import { useTheme } from '@/design/theme';
import { hitTarget, radius, spacing } from '@/design/tokens';
import { useAsyncData } from '@/lib/hooks/useAsyncData';
import { useI18n, type MessageKey } from '@/lib/i18n/provider';
import { copyTextToClipboard } from '@/lib/native/media';
import { API_ORIGIN, IS_API_ORIGIN_CONFIGURED } from '@/lib/supabase/env';
import {
  deleteLesson,
  getLessonById,
  getLessonParts,
  type AiLessonPart,
  type LessonSection,
} from '@/lib/supabase/lessons';
import { requestLessonBlueprint, requestLessonPart } from '@/features/lessons/lesson-api';
import { isWelcomeRequiredError } from '@/features/shared/r1fetch';

interface ReaderData {
  lesson: Awaited<ReturnType<typeof getLessonById>>;
  parts: AiLessonPart[];
}

const RTL_TEXT = /[\u0591-\u07ff\ufb1d-\ufdfd\ufe70-\ufefc]/;

function isRtlText(value: string): boolean {
  return RTL_TEXT.test(value);
}

function normalisePart(part: AiLessonPart): AiLessonPart {
  if (typeof part.content === 'string') {
    try {
      return { ...part, content: JSON.parse(part.content) };
    } catch {
      return { ...part, content: { partNumber: part.part_number, partTitle: part.title, summary: part.summary, sections: [] } };
    }
  }
  return part;
}

export default function LessonReaderScreen() {
  const { t, direction } = useI18n();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const lessonId = typeof id === 'string' ? id : '';

  const state = useAsyncData<ReaderData>(
    async () => {
      const [lesson, parts] = await Promise.all([getLessonById(lessonId), getLessonParts(lessonId)]);
      return { lesson, parts: parts.map(normalisePart) };
    },
    [lessonId],
    { enabled: Boolean(lessonId) },
  );

  const [activePart, setActivePart] = useState<number | null>(null);
  const [generatingPart, setGeneratingPart] = useState<number | null>(null);
  const [planning, setPlanning] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [welcomeRequired, setWelcomeRequired] = useState(false);

  const lesson = state.data?.lesson ?? null;
  const parts = useMemo(() => state.data?.parts ?? [], [state.data]);
  const blueprint = lesson?.blueprint ?? [];

  const active = activePart === null ? null : parts.find((p) => p.part_number === activePart) ?? null;

  const openPart = useCallback(
    async (partNumber: number) => {
      setActivePart(partNumber);
      setActionError(null);
      if (!IS_API_ORIGIN_CONFIGURED) {
        setActionError(t('lessons.apiUnavailable'));
        return;
      }
      if (parts.some((p) => p.part_number === partNumber)) return;

      setGeneratingPart(partNumber);
      try {
        const result = await requestLessonPart(lessonId, partNumber);
        const next = normalisePart(result.part);
        const current = state.data;
        if (current) {
          state.setData({
            ...current,
            parts: [...current.parts.filter((p) => p.part_number !== partNumber), next].sort(
              (a, b) => a.part_number - b.part_number,
            ),
          });
        }
      } catch (thrown) {
        if (isWelcomeRequiredError(thrown)) {
          setWelcomeRequired(true);
          setActionError(null);
        } else {
          setActionError(thrown instanceof Error ? thrown.message : t('lessons.partError'));
        }
      } finally {
        setGeneratingPart(null);
      }
    },
    [lessonId, parts, state, t],
  );

  const planLesson = useCallback(async () => {
    setPlanning(true);
    setActionError(null);
    setWelcomeRequired(false);
    try {
      const updated = await requestLessonBlueprint(lessonId);
      if (state.data) state.setData({ ...state.data, lesson: updated });
    } catch (thrown) {
      if (isWelcomeRequiredError(thrown)) {
        setWelcomeRequired(true);
      } else {
        setActionError(thrown instanceof Error ? thrown.message : t('lessons.planError'));
      }
    } finally {
      setPlanning(false);
    }
  }, [lessonId, state, t]);

  const confirmDeleteLesson = useCallback(() => {
    if (!lessonId || deleting) return;
    Alert.alert(t('lessons.deleteConfirmTitle'), t('lessons.deleteConfirmBody'), [
      { text: t('common.cancel'), style: 'cancel' },
      {
        text: t('common.delete'),
        style: 'destructive',
        onPress: () => {
          setDeleting(true);
          void deleteLesson(lessonId)
            .then(() => {
              router.back();
            })
            .catch(() => {
              setActionError(t('error.unknown'));
              setDeleting(false);
            });
        },
      },
    ]);
  }, [deleting, lessonId, router, t]);

  if (state.loading) {
    return (
      <Screen center>
        <Stack.Screen options={{ title: t('lessons.readerTitle') }} />
        <Spinner label={t('state.loading')} />
      </Screen>
    );
  }

  if (state.error) {
    return (
      <Screen center>
        <Stack.Screen options={{ title: t('lessons.readerTitle') }} />
        <StateView kind="error" body={t(state.error.messageKey)} onRetry={state.reload} />
      </Screen>
    );
  }

  if (!lesson) {
    return (
      <Screen center>
        <Stack.Screen options={{ title: t('lessons.readerTitle') }} />
        <StateView kind="empty" title={t('lessons.notFound')} body={t('lessons.notFoundBody')} />
      </Screen>
    );
  }

  const hasPrevious = activePart !== null && activePart > 1;
  const hasNext = activePart !== null && activePart < blueprint.length;

  return (
    <Screen scroll refreshing={state.refreshing} onRefresh={state.reload}>
      <Stack.Screen options={{ title: t('lessons.readerTitle') }} />

      <View style={styles.head}>
        <AppText variant="kicker" tone="faint">
          {lesson.subject.toUpperCase()} · {lesson.stage.toUpperCase()}
        </AppText>
        <AppText variant="title">{lesson.title}</AppText>
        <View style={[styles.metaRow, { flexDirection: direction.row }]}>
          <Badge label={`${t('common.level')} ${lesson.level}`} tone="neutral" />
          <Badge label={lesson.language.toUpperCase()} tone="neutral" />
          <Badge
            label={
              blueprint.length > 0
                ? t('lessons.partsPlanned', { count: blueprint.length })
                : t('lessons.noBlueprint')
            }
            tone={blueprint.length > 0 ? 'accent' : 'warning'}
          />
        </View>
        <View style={[styles.headActions, { flexDirection: direction.row }]}>
          <Button
            label={t('common.delete')}
            icon="trash-outline"
            variant="danger"
            fullWidth={false}
            loading={deleting}
            onPress={confirmDeleteLesson}
          />
        </View>
      </View>

      {welcomeRequired ? (
        <Card style={styles.planCard}>
          <AppText variant="subheading">{t('dashboard.welcomeRequiredTitle')}</AppText>
          <AppText variant="small" tone="muted">
            {t('dashboard.welcomeRequiredBody')}
          </AppText>
          {API_ORIGIN ? (
            <Button
              label={t('dashboard.openWelcome')}
              icon="open-outline"
              onPress={() => void WebBrowser.openBrowserAsync(`${API_ORIGIN}/welcome`)}
            />
          ) : null}
        </Card>
      ) : null}

      {actionError ? (
        <Card style={styles.errorCard}>
          <AppText variant="small" tone="danger">
            {actionError}
          </AppText>
        </Card>
      ) : null}

      {blueprint.length === 0 ? (
        <Card style={styles.planCard}>
          <AppText variant="subheading">{t('lessons.planTitle')}</AppText>
          <AppText variant="small" tone="muted">
            {t('lessons.planBody')}
          </AppText>
          <Button
            label={t('lessons.planAction')}
            icon="map-outline"
            onPress={planLesson}
            loading={planning}
            disabled={!IS_API_ORIGIN_CONFIGURED}
            style={styles.planButton}
          />
          {!IS_API_ORIGIN_CONFIGURED ? (
            <AppText variant="caption" tone="faint">
              {t('lessons.apiUnavailable')}
            </AppText>
          ) : null}
        </Card>
      ) : (
        <>
          <SectionHeader title={t('lessons.blueprint')} style={styles.sectionHeader} />
          <View style={styles.steps}>
            {blueprint.map((entry, index) => {
              const partNumber = index + 1;
              const ready = parts.some((p) => p.part_number === partNumber);
              const busy = generatingPart === partNumber;
              const selected = activePart === partNumber;
              return (
                <PartRow
                  key={`${partNumber}-${entry.title}`}
                  number={partNumber}
                  title={entry.title}
                  summary={entry.summary}
                  ready={ready}
                  busy={busy}
                  selected={selected}
                  onPress={() => void openPart(partNumber)}
                />
              );
            })}
          </View>

          {generatingPart !== null ? (
            <Card style={styles.generatingCard}>
              <Spinner label={t('lessons.generatingPart', { number: generatingPart })} />
              <AppText variant="caption" tone="faint" align="center">
                {t('lessons.generatingNote')}
              </AppText>
            </Card>
          ) : null}

          {active && generatingPart === null ? (
            <View style={styles.partBody}>
              <View style={styles.partHead}>
                <AppText variant="kicker" tone="faint">
                  {t('lessons.partOf', { index: active.part_number, total: blueprint.length })}
                </AppText>
                <AppText variant="heading">{active.content.partTitle || active.title}</AppText>
                {active.content.summary ? (
                  <AppText variant="small" tone="muted">
                    {active.content.summary}
                  </AppText>
                ) : null}
              </View>

              {(active.content.sections ?? []).map((section, index) => (
                <SectionCard key={`${active.id}-${index}`} section={section} />
              ))}

              <View style={[styles.pager, { flexDirection: direction.row }]}>
                <Button
                  label={t('lessons.previousPart')}
                  variant="secondary"
                  icon="chevron-back"
                  disabled={!hasPrevious || generatingPart !== null}
                  onPress={() => {
                    if (activePart !== null && hasPrevious) void openPart(activePart - 1);
                  }}
                  style={styles.pagerButton}
                />
                <Button
                  label={t('lessons.nextPart')}
                  variant="secondary"
                  icon="chevron-forward"
                  iconPosition="end"
                  disabled={!hasNext || generatingPart !== null}
                  onPress={() => {
                    if (activePart !== null && hasNext) void openPart(activePart + 1);
                  }}
                  style={styles.pagerButton}
                />
              </View>
            </View>
          ) : null}

          {!active && generatingPart === null ? (
            <Card style={styles.hintCard}>
              <AppText variant="small" tone="muted" align="center">
                {t('lessons.choosePart')}
              </AppText>
            </Card>
          ) : null}
        </>
      )}
    </Screen>
  );
}

function PartRow({
  number,
  title,
  summary,
  ready,
  busy,
  selected,
  onPress,
}: {
  number: number;
  title: string;
  summary: string;
  ready: boolean;
  busy: boolean;
  selected: boolean;
  onPress: () => void;
}) {
  const theme = useTheme().theme;
  const { t } = useI18n();

  return (
    <Pressable
      onPress={busy ? undefined : onPress}
      disabled={busy}
      accessibilityRole="button"
      accessibilityLabel={`${number}. ${title}`}
      accessibilityHint={summary}
      style={({ pressed }) => [
        styles.partRow,
        {
          backgroundColor: selected ? theme.accentSoft : theme.surface,
          borderColor: selected ? theme.accent : theme.border,
          opacity: pressed ? 0.85 : 1,
        },
      ]}>
      <View style={[styles.partNumber, { backgroundColor: ready ? theme.accent : theme.surfaceSunken }]}>
        {busy ? (
          <ActivityIndicator size="small" color={theme.onAccent} />
        ) : ready ? (
          <Icon name="checkmark" size={16} color={theme.onAccent} />
        ) : (
          <AppText variant="caption" tone="muted">
            {number}
          </AppText>
        )}
      </View>
      <View style={styles.partRowBody}>
        <AppText variant="smallStrong" numberOfLines={2}>
          {title}
        </AppText>
        <AppText variant="caption" tone="faint" numberOfLines={2}>
          {summary}
        </AppText>
      </View>
      <AppText variant="caption" tone={ready ? 'success' : 'faint'}>
        {ready ? t('lessons.ready') : t('lessons.generate')}
      </AppText>
    </Pressable>
  );
}

const SECTION_META: Record<
  LessonSection['type'],
  { icon: IconName; tone: 'default' | 'muted' | 'accent' | 'warning' | 'success'; labelKey: MessageKey }
> = {
  explanation: { icon: 'book-outline', tone: 'default', labelKey: 'lessons.section.explanation' },
  definition: { icon: 'bookmark-outline', tone: 'accent', labelKey: 'lessons.section.definition' },
  example: { icon: 'bulb-outline', tone: 'accent', labelKey: 'lessons.section.example' },
  formula: { icon: 'calculator-outline', tone: 'default', labelKey: 'lessons.section.formula' },
  note: { icon: 'information-circle-outline', tone: 'muted', labelKey: 'lessons.section.note' },
  warning: { icon: 'warning-outline', tone: 'warning', labelKey: 'lessons.section.warning' },
  practice: { icon: 'create-outline', tone: 'default', labelKey: 'lessons.section.practice' },
  summary: { icon: 'flag-outline', tone: 'success', labelKey: 'lessons.section.summary' },
};

function BodyText({ value, mono = false }: { value: string; mono?: boolean }) {
  const rtl = isRtlText(value);
  return (
    <AppText
      variant="body"
      style={[
        mono && styles.mono,
        rtl && { textAlign: 'right', writingDirection: 'rtl' },
      ]}>
      {value}
    </AppText>
  );
}

function SectionCard({ section }: { section: LessonSection }) {
  const theme = useTheme().theme;
  const { t, direction } = useI18n();
  const [copied, setCopied] = useState(false);
  const meta = SECTION_META[section.type] ?? SECTION_META.explanation;

  const background =
    section.type === 'warning'
      ? theme.warningSoft
      : section.type === 'note'
        ? theme.infoSoft
        : section.type === 'summary'
          ? theme.accentSoft
          : section.type === 'formula' || section.type === 'practice'
            ? theme.surfaceSunken
            : theme.surface;

  const tone = meta.tone === 'muted' ? 'default' : meta.tone;

  const copySection = () => {
    const titleText = section.title || t(meta.labelKey);
    const chunks = [titleText, section.content];
    if ('solution' in section && section.solution) chunks.push(section.solution);
    if ('solutions' in section && section.solutions) chunks.push(section.solutions);
    void copyTextToClipboard(chunks.join('\n\n')).then((ok) => {
      if (ok) {
        setCopied(true);
        setTimeout(() => setCopied(false), 1600);
      }
    });
  };

  return (
    <Card style={[styles.sectionCard, { backgroundColor: background }]}>
      <View style={[styles.sectionHead, { flexDirection: direction.row }]}>
        <Icon
          name={meta.icon}
          size={18}
          color={section.type === 'warning' ? theme.warning : theme.accentText}
        />
        <AppText variant="smallStrong" tone={tone} style={styles.sectionTitle}>
          {section.title || t(meta.labelKey)}
        </AppText>
        <Pressable
          onPress={copySection}
          accessibilityRole="button"
          accessibilityLabel={t('common.copy')}
          style={styles.copyHitTarget}>
          <Icon
            name={copied ? 'checkmark-outline' : 'copy-outline'}
            size={18}
            color={copied ? theme.accent : theme.textMuted}
          />
        </Pressable>
      </View>

      <BodyText value={section.content} mono={section.type === 'formula'} />

      {'solution' in section && section.solution ? (
        <>
          <Divider style={styles.solutionRule} />
          <AppText variant="caption" tone="faint">
            {t('lessons.solution')}
          </AppText>
          <BodyText value={section.solution} />
        </>
      ) : null}

      {'solutions' in section && section.solutions ? (
        <>
          <Divider style={styles.solutionRule} />
          <AppText variant="caption" tone="faint">
            {t('lessons.solutions')}
          </AppText>
          <BodyText value={section.solutions} />
        </>
      ) : null}
    </Card>
  );
}

const styles = StyleSheet.create({
  head: { gap: spacing.sm, marginBottom: spacing.xl },
  metaRow: { flexWrap: 'wrap', gap: spacing.sm, marginTop: spacing.xs },
  headActions: { marginTop: spacing.xs, gap: spacing.sm },
  copyHitTarget: {
    width: hitTarget.min,
    height: hitTarget.min,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorCard: { marginBottom: spacing.lg, borderColor: 'transparent' },
  planCard: { gap: spacing.md, marginTop: spacing.md },
  planButton: { marginTop: spacing.xs },
  sectionHeader: { marginBottom: spacing.md },
  steps: { gap: spacing.sm },
  partRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    padding: spacing.md,
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: radius.md,
    minHeight: 64,
  },
  partNumber: {
    width: 32,
    height: 32,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  partRowBody: { flex: 1, gap: spacing.xxs },
  generatingCard: { marginTop: spacing.xl, gap: spacing.sm, paddingVertical: spacing.xxl },
  partBody: { marginTop: spacing.xxl, gap: spacing.md },
  partHead: { gap: spacing.xs, marginBottom: spacing.xs },
  sectionCard: { gap: spacing.sm },
  sectionHead: { alignItems: 'center', gap: spacing.sm },
  sectionTitle: { flex: 1 },
  mono: { fontFamily: 'monospace' },
  solutionRule: { marginVertical: spacing.xs },
  pager: { gap: spacing.md, marginTop: spacing.lg },
  pagerButton: { flex: 1 },
  hintCard: { marginTop: spacing.xxl, paddingVertical: spacing.xxl },
});
