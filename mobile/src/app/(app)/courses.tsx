/**
 * Course Generator — full 4-mode mobile implementation sharing the Next.js
 * AI course endpoints (`course`, `dialogue`, `quiz` w/ reference PDF, and 5-step
 * adaptive `script` discovery).
 */

import React, { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import * as WebBrowser from 'expo-web-browser';

import {
  AppHeader,
  AppText,
  Badge,
  Button,
  Card,
  ChipRow,
  ProgressBar,
  Screen,
  TextField,
  type ChipOption,
} from '@/design/components';
import { spacing } from '@/design/tokens';
import { useTheme } from '@/design/theme';
import {
  fetchScriptQuestion,
  generateDialogue,
  generateQuiz,
  generateScript,
  SCRIPT_DISCOVERY_STEPS,
  type DialogueParticipant,
  type GeneratedCourseDocument,
  type ScriptDiscoveryAnswer,
  type ScriptDiscoveryQuestion,
} from '@/features/courses/course-api';
import { CourseDocumentView } from '@/features/courses/CourseDocumentView';
import { isWelcomeRequiredError } from '@/features/shared/r1fetch';
import { useI18n } from '@/lib/i18n/provider';
import { pickPdfAsDataUrl, type PickedPdfResult } from '@/lib/native/media';
import { navigatePush } from '@/lib/routing/navigation';
import { ROUTES } from '@/lib/routing/routes';
import { API_ORIGIN } from '@/lib/supabase/env';

type CourseMode = 'course' | 'dialogue' | 'quiz' | 'script';

export default function CoursesScreen() {
  const { t, locale, direction } = useI18n();
  const theme = useTheme().theme;

  const [mode, setMode] = useState<CourseMode>('dialogue');
  const [topic, setTopic] = useState('');
  const [level, setLevel] = useState('Secondary');

  // Dialogue fields
  const [purpose, setPurpose] = useState('');
  const [participants, setParticipants] = useState<DialogueParticipant[]>([
    { name: 'Tutor', role: 'Teacher' },
    { name: 'Student', role: 'Learner' },
  ]);

  // Quiz fields
  const [instructions, setInstructions] = useState('');
  const [referencePdf, setReferencePdf] = useState<PickedPdfResult | null>(null);

  // Script 5-step adaptive discovery state
  const [scriptAnswers, setScriptAnswers] = useState<ScriptDiscoveryAnswer[]>([]);
  const [activeQuestion, setActiveQuestion] = useState<ScriptDiscoveryQuestion | null>(null);
  const [otherAnswer, setOtherAnswer] = useState('');

  // Shared execution state
  const [resultDoc, setResultDoc] = useState<GeneratedCourseDocument | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [welcomeRequired, setWelcomeRequired] = useState(false);

  const busyRef = useRef(false);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, []);

  const modeOptions: ChipOption<CourseMode>[] = [
    { value: 'course', label: t('courses.mode.course') },
    { value: 'dialogue', label: t('courses.mode.dialogue') },
    { value: 'quiz', label: t('courses.mode.quiz') },
    { value: 'script', label: t('courses.mode.script') },
  ];

  const handleError = (thrown: unknown) => {
    if (isWelcomeRequiredError(thrown)) {
      setWelcomeRequired(true);
      setError(null);
      return;
    }
    const msg = thrown instanceof Error ? thrown.message : '';
    setError(msg && msg.length <= 280 ? msg : t('error.unknown'));
  };

  const resetOutput = () => {
    setResultDoc(null);
    setError(null);
    setWelcomeRequired(false);
    setScriptAnswers([]);
    setActiveQuestion(null);
    setOtherAnswer('');
  };

  const handleModeChange = (next: CourseMode) => {
    abortRef.current?.abort();
    busyRef.current = false;
    setBusy(false);
    setMode(next);
    resetOutput();
  };

  const runGenerateDialogue = async () => {
    const cleanTopic = topic.trim();
    const validParticipants = participants.filter((p) => p.name.trim().length > 0);
    if (!cleanTopic || validParticipants.length < 2 || busyRef.current) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    setWelcomeRequired(false);

    try {
      const doc = await generateDialogue(
        {
          topic: cleanTopic,
          language: locale,
          level,
          purpose,
          participants: validParticipants,
        },
        controller.signal,
      );
      setResultDoc(doc);
    } catch (thrown) {
      if (!controller.signal.aborted) handleError(thrown);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const handleAttachPdf = async () => {
    try {
      const picked = await pickPdfAsDataUrl();
      if (picked) {
        setReferencePdf(picked);
        setError(null);
      }
    } catch (thrown) {
      if (thrown instanceof Error && thrown.message === 'ATTACHMENT_TOO_LARGE') {
        setError(t('assistant.attachmentLimit'));
      } else {
        setError(t('error.unknown'));
      }
    }
  };

  const runGenerateQuiz = async () => {
    const cleanTopic = topic.trim();
    if ((!cleanTopic && !referencePdf) || busyRef.current) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    setWelcomeRequired(false);

    try {
      const doc = await generateQuiz(
        {
          topic: cleanTopic,
          language: locale,
          level,
          instructions,
          referencePdf: referencePdf?.dataUrl,
        },
        controller.signal,
      );
      setResultDoc(doc);
    } catch (thrown) {
      if (!controller.signal.aborted) handleError(thrown);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const startScriptDiscovery = async () => {
    const cleanTopic = topic.trim();
    if (!cleanTopic || busyRef.current) return;

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    busyRef.current = true;
    setBusy(true);
    setError(null);
    setWelcomeRequired(false);
    setScriptAnswers([]);
    setResultDoc(null);

    try {
      const q = await fetchScriptQuestion(
        { topic: cleanTopic, step: 1, answers: [], language: locale, level },
        controller.signal,
      );
      setActiveQuestion(q);
    } catch (thrown) {
      if (!controller.signal.aborted) handleError(thrown);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const submitScriptAnswer = async (value: string, usedOther = false) => {
    if (!activeQuestion || !value.trim() || busyRef.current) return;

    const nextAnswers: ScriptDiscoveryAnswer[] = [
      ...scriptAnswers,
      { question: activeQuestion.question, value: value.trim(), usedOther },
    ];
    setScriptAnswers(nextAnswers);
    setOtherAnswer('');

    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    busyRef.current = true;
    setBusy(true);
    setError(null);

    try {
      if (nextAnswers.length >= SCRIPT_DISCOVERY_STEPS) {
        const doc = await generateScript(
          { topic, answers: nextAnswers, language: locale, level },
          controller.signal,
        );
        setActiveQuestion(null);
        setResultDoc(doc);
      } else {
        const nextQ = await fetchScriptQuestion(
          {
            topic,
            step: nextAnswers.length + 1,
            answers: nextAnswers,
            language: locale,
            level,
          },
          controller.signal,
        );
        setActiveQuestion(nextQ);
      }
    } catch (thrown) {
      if (!controller.signal.aborted) handleError(thrown);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  const updateParticipant = (index: number, patch: Partial<DialogueParticipant>) => {
    setParticipants((prev) =>
      prev.map((item, idx) => (idx === index ? { ...item, ...patch } : item)),
    );
  };

  return (
    <Screen scroll keyboard>
      <AppHeader
        title={t('nav.courses')}
        subtitle={t('courses.subtitle')}
        kicker={t('nav.label')}
      />

      <View style={styles.modeRow}>
        <ChipRow
          options={modeOptions}
          value={mode}
          onChange={handleModeChange}
        />
      </View>

      {welcomeRequired ? (
        <Card style={styles.card}>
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

      {error ? (
        <Card style={[styles.card, { backgroundColor: theme.surfaceSunken }]}>
          <AppText variant="small" tone="danger">
            {error}
          </AppText>
        </Card>
      ) : null}

      {mode === 'course' ? (
        <Card style={styles.card}>
          <AppText variant="body">{t('courses.lessonCourseHint')}</AppText>
          <Button
            label={t('courses.openLessonGenerator')}
            icon="book-outline"
            onPress={() => navigatePush(ROUTES.lessonsNew)}
          />
        </Card>
      ) : resultDoc ? (
        <CourseDocumentView document={resultDoc} onReset={resetOutput} />
      ) : (
        <View style={styles.formStack}>
          <Card style={styles.card}>
            <TextField
              label={t('courses.topicLabel')}
              placeholder={t('courses.topicPlaceholder')}
              value={topic}
              onChangeText={setTopic}
              maxLength={200}
            />
            <TextField
              label={t('courses.levelLabel')}
              value={level}
              onChangeText={setLevel}
              maxLength={60}
            />

            {mode === 'dialogue' ? (
              <>
                <TextField
                  label={t('courses.purposeLabel')}
                  value={purpose}
                  onChangeText={setPurpose}
                  maxLength={200}
                />
                <AppText variant="smallStrong">{t('courses.participantsLabel')}</AppText>
                {participants.map((p, index) => (
                  <View key={index} style={[styles.participantRow, { flexDirection: direction.row }]}>
                    <TextField
                      label={`${index + 1}`}
                      value={p.name}
                      onChangeText={(name) => updateParticipant(index, { name })}
                      style={styles.flexHalf}
                    />
                    <TextField
                      label={t('courses.purposeLabel')}
                      value={p.role ?? ''}
                      onChangeText={(role) => updateParticipant(index, { role })}
                      style={styles.flexHalf}
                    />
                    {participants.length > 2 ? (
                      <Button
                        label={t('common.remove')}
                        variant="ghost"
                        fullWidth={false}
                        onPress={() =>
                          setParticipants((prev) => prev.filter((_, i) => i !== index))
                        }
                      />
                    ) : null}
                  </View>
                ))}
                {participants.length < 5 ? (
                  <Button
                    label={t('courses.addParticipant')}
                    icon="add-outline"
                    variant="secondary"
                    onPress={() =>
                      setParticipants((prev) => [
                        ...prev,
                        { name: `Speaker ${prev.length + 1}`, role: '' },
                      ])
                    }
                  />
                ) : null}
                <Button
                  label={busy ? t('courses.generating') : t('courses.generate')}
                  icon="sparkles-outline"
                  loading={busy}
                  disabled={!topic.trim() || busy}
                  onPress={() => void runGenerateDialogue()}
                  size="lg"
                />
              </>
            ) : null}

            {mode === 'quiz' ? (
              <>
                <TextField
                  label={t('courses.instructionsLabel')}
                  value={instructions}
                  onChangeText={setInstructions}
                  multiline
                  numberOfLines={3}
                  maxLength={600}
                />
                {referencePdf ? (
                  <View style={[styles.pdfRow, { flexDirection: direction.row }]}>
                    <Badge
                      label={t('courses.pdfAttached', { name: referencePdf.name })}
                      tone="accent"
                    />
                    <Button
                      label={t('common.remove')}
                      variant="ghost"
                      fullWidth={false}
                      onPress={() => setReferencePdf(null)}
                    />
                  </View>
                ) : (
                  <Button
                    label={t('courses.attachReferencePdf')}
                    icon="document-attach-outline"
                    variant="secondary"
                    disabled={busy}
                    onPress={() => void handleAttachPdf()}
                  />
                )}
                <Button
                  label={busy ? t('courses.generating') : t('courses.generate')}
                  icon="sparkles-outline"
                  loading={busy}
                  disabled={(!topic.trim() && !referencePdf) || busy}
                  onPress={() => void runGenerateQuiz()}
                  size="lg"
                />
              </>
            ) : null}

            {mode === 'script' ? (
              !activeQuestion ? (
                <Button
                  label={busy ? t('courses.generating') : t('courses.startDiscovery')}
                  icon="compass-outline"
                  loading={busy}
                  disabled={!topic.trim() || busy}
                  onPress={() => void startScriptDiscovery()}
                  size="lg"
                />
              ) : (
                <View style={styles.discoveryBox}>
                  <View style={[styles.discoveryHead, { flexDirection: direction.row }]}>
                    <AppText variant="caption" tone="accent">
                      {t('courses.scriptStep', {
                        step: scriptAnswers.length + 1,
                        total: SCRIPT_DISCOVERY_STEPS,
                      })}
                    </AppText>
                    <Button
                      label={t('courses.reset')}
                      variant="ghost"
                      fullWidth={false}
                      onPress={resetOutput}
                    />
                  </View>
                  <ProgressBar
                    value={scriptAnswers.length / SCRIPT_DISCOVERY_STEPS}
                  />
                  <AppText variant="subheading">{activeQuestion.question}</AppText>
                  <View style={styles.choiceList}>
                    {activeQuestion.choices.map((choice) => (
                      <Button
                        key={choice}
                        label={choice}
                        variant="secondary"
                        disabled={busy}
                        onPress={() => void submitScriptAnswer(choice, false)}
                      />
                    ))}
                  </View>
                  <View style={[styles.otherRow, { flexDirection: direction.row }]}>
                    <TextField
                      label={t('courses.otherPlaceholder')}
                      placeholder={t('courses.otherPlaceholder')}
                      value={otherAnswer}
                      onChangeText={setOtherAnswer}
                      style={styles.flexOne}
                    />
                    <Button
                      label={t('common.continue')}
                      fullWidth={false}
                      loading={busy}
                      disabled={!otherAnswer.trim() || busy}
                      onPress={() => void submitScriptAnswer(otherAnswer, true)}
                    />
                  </View>
                </View>
              )
            ) : null}
          </Card>
        </View>
      )}
    </Screen>
  );
}

const styles = StyleSheet.create({
  modeRow: { marginBottom: spacing.md },
  formStack: { gap: spacing.lg, paddingBottom: spacing.xxl },
  card: { gap: spacing.md, marginBottom: spacing.md },
  participantRow: { alignItems: 'flex-end', gap: spacing.xs },
  flexHalf: { flex: 1 },
  flexOne: { flex: 1 },
  pdfRow: { alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: spacing.xs },
  discoveryBox: { gap: spacing.md, paddingTop: spacing.xs },
  discoveryHead: { alignItems: 'center', justifyContent: 'space-between' },
  choiceList: { gap: spacing.sm },
  otherRow: { alignItems: 'flex-end', gap: spacing.sm },
});
