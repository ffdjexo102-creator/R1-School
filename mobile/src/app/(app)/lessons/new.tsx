/**
 * New lesson — creates the lesson shell instantly (no LLM call).
 *
 * Planning and generation happen in the reader, so this screen only validates
 * the topic and writes one row. The subject is optional; stage and level use
 * the same defaults the web library uses for a first lesson.
 */

import React, { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { Stack } from 'expo-router';

import { AppText, Button, Card, Screen, TextField } from '@/design/components';
import { spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';
import { navigateReplace } from '@/lib/routing/navigation';
import { IS_API_ORIGIN_CONFIGURED } from '@/lib/supabase/env';
import { createLesson } from '@/features/lessons/lesson-api';

export default function NewLessonScreen() {
  const { t, locale } = useI18n();
  const [topic, setTopic] = useState('');
  const [subject, setSubject] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const submit = async () => {
    const cleanTopic = topic.trim();
    if (cleanTopic.length < 3) {
      setError(t('lessons.topicTooShort'));
      return;
    }
    if (!IS_API_ORIGIN_CONFIGURED) {
      setError(t('lessons.apiUnavailable'));
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const lesson = await createLesson({
        topic: cleanTopic,
        subject: subject.trim() || undefined,
        language: locale,
      });
      navigateReplace(`/lessons/${lesson.id}`);
    } catch (thrown) {
      setError(thrown instanceof Error ? thrown.message : t('lessons.createError'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Screen scroll keyboard>
      <Stack.Screen options={{ title: t('lessons.newLesson') }} />
      <View style={styles.body}>
        <AppText variant="title">{t('lessons.newLesson')}</AppText>
        <AppText variant="small" tone="muted">
          {t('lessons.newLessonBody')}
        </AppText>

        <TextField
          label={t('lessons.topicLabel')}
          placeholder={t('lessons.topicPlaceholder')}
          value={topic}
          onChangeText={setTopic}
          autoFocus
          maxLength={120}
          returnKeyType="next"
        />
        <TextField
          label={t('lessons.subjectLabel')}
          placeholder={t('lessons.subjectPlaceholder')}
          value={subject}
          onChangeText={setSubject}
          maxLength={60}
        />

        {error ? (
          <Card style={styles.errorCard}>
            <AppText variant="small" tone="danger">
              {error}
            </AppText>
          </Card>
        ) : null}

        <Button
          label={t('lessons.createLesson')}
          icon="sparkles-outline"
          onPress={submit}
          loading={busy}
          size="lg"
          style={styles.submit}
        />
        <AppText variant="caption" tone="faint">
          {t('lessons.createNote')}
        </AppText>
      </View>
    </Screen>
  );
}

const styles = StyleSheet.create({
  body: { gap: spacing.lg, paddingTop: spacing.sm },
  errorCard: { borderColor: 'transparent' },
  submit: { marginTop: spacing.md },
});
