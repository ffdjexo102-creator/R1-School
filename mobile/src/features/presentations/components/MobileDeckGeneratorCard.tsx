/**
 * Standalone AI Presentation Generator card for the mobile Presentations library.
 *
 * Mirrors the Web generator flow:
 *   1. User describes topic / audience / goal + optionally sets slide count
 *   2. User optionally uploads & extracts source documents / images (`/api/files`)
 *   3. Creates (or reuses on retry) a deck via `createDeck`, runs the server
 *      Architect + Designer pipeline (`action: 'plan'` -> optional `apply`), and
 *      navigates directly into the generated deck editor once committed.
 */

import React, { useCallback, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, Badge, Button, Card, TextField } from '@/design/components';
import { spacing } from '@/design/tokens';
import { AppError } from '@/lib/api/errors';
import { useI18n } from '@/lib/i18n/provider';

import {
  agentErrorsOf,
  agentSummaryOf,
  createDeck,
  isMissingProviderKey,
  runAgent,
  type AgentResult,
} from '../deck-api';
import { operationsOf } from '../draft';
import { SourceAttachmentsBar, useSourceAttachments } from './SourceAttachmentsBar';

export interface MobileDeckGeneratorCardProps {
  onCancel: () => void;
  onGenerated: (deckId: string, result: AgentResult) => void;
}

function deriveDeckTitle(intent: string, attachmentNames: string[]): string {
  const cleaned = intent
    .replace(/\b(create|build|make|design|generate|draft)\s+(a|an|the)?\s*(\d+[\s-]*slide[s]?\s*)?(presentation|deck|slides?)\s*(about|on|for)?/gi, '')
    .trim();
  const firstClause = (cleaned || attachmentNames[0]?.replace(/\.[^.]+$/, '') || 'AI Presentation')
    .split(/[\n.!?;]/)[0]
    .trim();
  return firstClause.slice(0, 80) || 'AI Presentation';
}

export function MobileDeckGeneratorCard({
  onCancel,
  onGenerated,
}: MobileDeckGeneratorCardProps) {
  const { t } = useI18n();
  const attachments = useSourceAttachments();

  const [intent, setIntent] = useState('');
  const [slideCountInput, setSlideCountInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [needsKey, setNeedsKey] = useState(false);
  const createdDeckIdRef = useRef<string | null>(null);

  const canSubmit =
    !busy &&
    !attachments.hasInFlight &&
    (intent.trim().length > 0 || attachments.readyFileIds.length > 0);

  const generate = useCallback(async () => {
    if (!canSubmit) return;
    setBusy(true);
    setErrorMsg(null);
    setNeedsKey(false);

    const trimmedIntent = intent.trim();
    const parsedCount = Number.parseInt(slideCountInput.trim(), 10);
    const hasValidCount = Number.isFinite(parsedCount) && parsedCount >= 2 && parsedCount <= 20;
    const basePrompt =
      trimmedIntent ||
      'Create a well-structured professional presentation grounded in the attached source files.';
    const effectiveIntent =
      hasValidCount && !/\b\d+\s*-?\s*slides?\b/i.test(basePrompt)
        ? `Create a ${parsedCount}-slide presentation: ${basePrompt}`
        : basePrompt;

    try {
      let deckId = createdDeckIdRef.current;
      if (!deckId) {
        const title = deriveDeckTitle(
          trimmedIntent,
          attachments.items.map((i) => i.asset.name),
        );
        const created = await createDeck(title);
        deckId = created.id;
        createdDeckIdRef.current = deckId;
      }

      const context =
        attachments.readyFileIds.length > 0
          ? {
              fileIds: attachments.readyFileIds,
              taskQuery: basePrompt,
            }
          : undefined;

      let response = await runAgent({
        presentationId: deckId,
        action: 'plan',
        intent: effectiveIntent,
        context,
        label: 'AI Presentation Architect',
      });

      if (response.status === 'preview') {
        const ops = operationsOf(response);
        if (ops.length > 0) {
          response = await runAgent({
            presentationId: deckId,
            action: 'apply',
            operations: ops,
            intent: effectiveIntent,
            context,
            label: 'AI Presentation Architect',
          });
        }
      }

      if (response.status === 'error') {
        const messages = agentErrorsOf(response).map((e) => e.message).filter(Boolean);
        setErrorMsg(messages.join('\n') || 'Generation failed.');
        return;
      }

      if (response.status === 'applied') {
        onGenerated(deckId, response);
        return;
      }

      setErrorMsg(agentSummaryOf(response) || 'Generation did not produce a completed deck.');
    } catch (thrown) {
      if (isMissingProviderKey(thrown)) {
        setNeedsKey(true);
        setErrorMsg(t('presentations.agentMissingKey'));
      } else if (thrown instanceof AppError) {
        setErrorMsg(
          thrown.message && thrown.message !== thrown.kind
            ? thrown.message
            : t(thrown.messageKey),
        );
      } else if (thrown instanceof Error) {
        setErrorMsg(thrown.message);
      } else {
        setErrorMsg('Presentation generation failed.');
      }
    } finally {
      setBusy(false);
    }
  }, [attachments.items, attachments.readyFileIds, canSubmit, intent, onGenerated, slideCountInput, t]);

  return (
    <Card style={styles.card} testID="ai-deck-generator-card">
      <View style={styles.headerRow}>
        <AppText variant="subheading">{t('presentations.generateAiTitle')}</AppText>
        <Badge label="AI" tone="accent" />
      </View>

      <TextField
        label={t('presentations.generateAiTopic')}
        placeholder={t('presentations.generateAiPlaceholder')}
        value={intent}
        onChangeText={setIntent}
        multiline
        maxLength={3000}
        style={styles.intentInput}
        testID="ai-generator-intent"
      />

      <TextField
        label={t('presentations.generateAiSlides')}
        placeholder="e.g. 8"
        value={slideCountInput}
        onChangeText={(text) => setSlideCountInput(text.replace(/[^0-9]/g, '').slice(0, 2))}
        keyboardType="number-pad"
        maxLength={2}
        testID="ai-generator-slides"
      />

      <SourceAttachmentsBar
        items={attachments.items}
        pickerError={attachments.pickerError}
        disabled={busy}
        onAttachDocuments={() => void attachments.attachDocuments()}
        onAttachImage={() => void attachments.attachImage()}
        onRetryItem={attachments.retryItem}
        onRemoveItem={attachments.removeItem}
      />

      {busy ? (
        <AppText variant="small" tone="muted" testID="ai-generator-busy">
          {t('presentations.generateAiRunning')}
        </AppText>
      ) : null}

      {errorMsg ? (
        <View style={styles.errorBox}>
          <AppText variant="small" tone={needsKey ? 'warning' : 'danger'} testID="ai-generator-error">
            {errorMsg}
          </AppText>
        </View>
      ) : null}

      <View style={styles.actions}>
        <Button
          label={t('common.cancel')}
          variant="ghost"
          fullWidth={false}
          disabled={busy}
          onPress={onCancel}
          style={styles.actionBtn}
          testID="ai-generator-cancel"
        />
        <Button
          label={errorMsg ? t('presentations.generateAiRetry') : t('presentations.generateAiAction')}
          icon="sparkles-outline"
          fullWidth={false}
          disabled={!canSubmit}
          loading={busy}
          onPress={() => void generate()}
          style={styles.actionBtn}
          testID="ai-generator-submit"
        />
      </View>
    </Card>
  );
}

const styles = StyleSheet.create({
  card: { marginTop: spacing.lg, gap: spacing.md },
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  intentInput: { minHeight: 96 },
  errorBox: { gap: spacing.xxs },
  actions: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'flex-end', gap: spacing.sm },
  actionBtn: { minWidth: 112, flexShrink: 1 },
});
