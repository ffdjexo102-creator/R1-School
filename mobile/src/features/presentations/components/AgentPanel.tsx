/**
 * Studio assistant — the LLM turns that build and edit decks.
 *
 * Mirrors the web agent's three-step contract rather than inventing a chat:
 *
 *   discuss → an answer, nothing applied
 *   design  → a list of operations the model proposes
 *   apply   → those operations, echoed back to be validated and committed
 *
 * The client never invents operations and never applies anything implicitly:
 * a preview stays a preview until the user taps Apply. A 401 here means "this
 * account has no provider key", which is an entitlement the server owns, so it
 * is reported as exactly that instead of a generic failure.
 */

import React, { useCallback, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, Badge, Button, Card, SectionHeader, TextField } from '@/design/components';
import { spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';
import { AppError } from '@/lib/api/errors';

import {
  agentSummaryOf,
  isMissingProviderKey,
  runAgent,
  type AgentAction,
  type AgentResult,
} from '../deck-api';
import { appliedDocumentOf, nextAgentStep, operationFailureMessages, operationsOf } from '../draft';

export interface AgentPanelProps {
  deckId: string;
  /** Scoped editing target; omitted to act on the whole deck. */
  slideId?: string;
  /** Called with the document the server committed after an applied turn. */
  onApplied: (document: import('../deck-api').DeckDocument) => void;
}

export function AgentPanel({ deckId, slideId, onApplied }: AgentPanelProps) {
  const { t } = useI18n();

  const [intent, setIntent] = useState('');
  const [result, setResult] = useState<AgentResult | null>(null);
  const [busy, setBusy] = useState<AgentAction | null>(null);
  const [error, setError] = useState<AppError | null>(null);

  const run = useCallback(
    async (action: AgentAction, operations?: unknown[]) => {
      if (!intent.trim() && action !== 'apply') return;
      setBusy(action);
      setError(null);
      try {
        const response = await runAgent({
          presentationId: deckId,
          action,
          intent: intent.trim() || undefined,
          slideId,
          operations,
          label: action === 'apply' ? intent.trim().slice(0, 80) : undefined,
        });
        setResult(response);
        const applied = appliedDocumentOf(response);
        if (applied) onApplied(applied);
      } catch (thrown) {
        setError(thrown instanceof AppError ? thrown : new AppError('unknown'));
      } finally {
        setBusy(null);
      }
    },
    [deckId, intent, onApplied, slideId],
  );

  const step = result ? nextAgentStep(result) : null;
  const pending = result ? operationsOf(result) : [];
  const failures = result ? operationFailureMessages(result) : [];
  const needsKey = isMissingProviderKey(error);

  return (
    <View style={styles.root}>
      <SectionHeader title={t('presentations.agentSection')} style={styles.header} />
      <Card style={styles.card}>
        <AppText variant="small" tone="muted">
          {t('presentations.agentSubtitle')}
        </AppText>

        <TextField
          label={t('presentations.agentIntent')}
          value={intent}
          onChangeText={setIntent}
          multiline
          maxLength={2000}
          style={styles.intent}
          testID="agent-intent"
        />

        <View style={styles.actions}>
          <Button
            label={t('presentations.agentDiscuss')}
            variant="secondary"
            icon="chatbubble-ellipses-outline"
            fullWidth={false}
            disabled={!intent.trim() || busy !== null}
            loading={busy === 'discuss'}
            onPress={() => void run('discuss')}
            style={styles.action}
            testID="agent-discuss"
          />
          <Button
            label={t('presentations.agentDesign')}
            icon="sparkles-outline"
            fullWidth={false}
            disabled={!intent.trim() || busy !== null}
            loading={busy === 'design'}
            onPress={() => void run('design')}
            style={styles.action}
            testID="agent-design"
          />
        </View>

        {busy !== null ? (
          <AppText variant="small" tone="muted">
            {t('presentations.agentBusy')}
          </AppText>
        ) : null}

        {needsKey ? (
          <AppText variant="small" tone="warning">
            {t('presentations.agentMissingKey')}
          </AppText>
        ) : error ? (
          <AppText variant="small" tone="danger">
            {t(error.messageKey)}
          </AppText>
        ) : null}

        {failures.length > 0 ? (
          <View style={styles.failures}>
            {failures.map((message, index) => (
              <AppText key={`${index}-${message}`} variant="small" tone="danger">
                {message}
              </AppText>
            ))}
          </View>
        ) : null}

        {result && step === 'answered' ? (
          <View style={styles.result}>
            <Badge label={t('presentations.agentSection')} tone="info" />
            <AppText variant="body">{agentSummaryOf(result)}</AppText>
          </View>
        ) : null}

        {result && step === 'preview' ? (
          <View style={styles.result}>
            <View style={styles.resultHeader}>
              <Badge
                label={t('presentations.agentPending', { count: pending.length })}
                tone="accent"
              />
            </View>
            {result.status === 'preview' && result.summary ? (
              <AppText variant="body">{result.summary}</AppText>
            ) : null}
            <Button
              label={t('presentations.agentApply')}
              fullWidth={false}
              loading={busy === 'apply'}
              onPress={() => void run('apply', pending)}
              style={styles.apply}
              testID="agent-apply"
            />
            <AppText variant="caption" tone="faint">
              {t('presentations.agentApplyHint')}
            </AppText>
          </View>
        ) : null}

        {result && step === 'applied' ? (
          <View style={styles.result}>
            <Badge label={t('presentations.saved')} tone="success" />
            {agentSummaryOf(result) ? (
              <AppText variant="body">{agentSummaryOf(result)}</AppText>
            ) : null}
          </View>
        ) : null}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: spacing.md },
  header: { marginTop: spacing.xxl },
  card: { gap: spacing.md },
  intent: { minHeight: 96 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  action: { minWidth: 148 },
  failures: { gap: spacing.xxs },
  result: { gap: spacing.sm, paddingTop: spacing.xs },
  resultHeader: { flexDirection: 'row', gap: spacing.xs },
  apply: { alignSelf: 'flex-start', minWidth: 160 },
});
