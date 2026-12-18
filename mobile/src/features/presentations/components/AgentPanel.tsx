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

import React, { useCallback, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { AppText, Badge, Button, Card, SectionHeader, TextField } from '@/design/components';
import { useTheme } from '@/design/theme';
import { spacing } from '@/design/tokens';
import { useI18n } from '@/lib/i18n/provider';
import { AppError } from '@/lib/api/errors';
import { navigatePush } from '@/lib/routing/navigation';
import { ROUTES } from '@/lib/routing/routes';

import {
  agentSummaryLinesOf,
  agentSummaryOf,
  isMissingProviderKey,
  runAgent,
  type AgentAction,
  type AgentResult,
  type DeckDocument,
} from '../deck-api';
import {
  appliedDocumentOf,
  appliedVersionOf,
  nextAgentStep,
  operationFailureMessages,
  operationsOf,
  proposalOf,
} from '../draft';
import { SourceAttachmentsBar, useSourceAttachments } from './SourceAttachmentsBar';

export interface AgentPanelProps {
  deckId: string;
  /** Scoped editing target; omitted to act on the whole deck. */
  slideId?: string;
  /** Current deck theme name for design awareness. */
  themeName?: string;
  /** Selected canvas element IDs for targeted edits. */
  selectedElementIds?: string[];
  /** Called with the document (and optional monotonic version) committed after an applied turn. */
  onApplied: (document: DeckDocument, version?: number) => void;
}

export function AgentPanel({
  deckId,
  slideId,
  themeName,
  selectedElementIds,
  onApplied,
}: AgentPanelProps) {
  const { t } = useI18n();
  const { theme } = useTheme();
  const attachments = useSourceAttachments();

  const [intent, setIntent] = useState('');
  const [result, setResult] = useState<AgentResult | null>(null);
  const [busy, setBusy] = useState<AgentAction | null>(null);
  const [error, setError] = useState<AppError | null>(null);
  const [lastRequest, setLastRequest] = useState<{
    action: AgentAction;
    intent?: string;
    operations?: unknown[];
  } | null>(null);
  const inFlightRef = useRef(false);

  const run = useCallback(
    async (action: AgentAction, operations?: unknown[], overrideIntent?: string) => {
      if (inFlightRef.current) return;
      const rawIntent = (overrideIntent ?? intent).trim();
      const hasReadyFiles = attachments.readyFileIds.length > 0;
      const effectiveIntent =
        rawIntent ||
        (hasReadyFiles && action !== 'apply'
          ? 'Create a well-structured presentation grounded in the attached source files.'
          : '');
      if (!effectiveIntent && action !== 'apply') return;
      inFlightRef.current = true;
      setLastRequest({
        action,
        intent: effectiveIntent || undefined,
        operations,
      });
      setBusy(action);
      setError(null);
      try {
        const context = hasReadyFiles
          ? {
              fileIds: attachments.readyFileIds,
              taskQuery: effectiveIntent || undefined,
            }
          : undefined;
        const selection = selectedElementIds?.length
          ? { elementIds: selectedElementIds }
          : undefined;
        const response = await runAgent({
          presentationId: deckId,
          action,
          intent: effectiveIntent || undefined,
          slideId,
          theme: themeName,
          selection,
          context,
          operations,
          label: action === 'apply' ? (effectiveIntent || 'AI edit').slice(0, 80) : undefined,
        });
        setResult(response);
        const applied = appliedDocumentOf(response);
        if (applied) onApplied(applied, appliedVersionOf(response));
      } catch (thrown) {
        setError(thrown instanceof AppError ? thrown : new AppError('unknown'));
      } finally {
        inFlightRef.current = false;
        setBusy(null);
      }
    },
    [attachments.readyFileIds, deckId, intent, onApplied, selectedElementIds, slideId, themeName],
  );

  const retryLast = useCallback(() => {
    if (!lastRequest || inFlightRef.current) return;
    void run(lastRequest.action, lastRequest.operations, lastRequest.intent);
  }, [lastRequest, run]);

  const step = result ? nextAgentStep(result) : null;
  const pending = result ? operationsOf(result) : [];
  const failures = result ? operationFailureMessages(result) : [];
  const summaryLines = result ? agentSummaryLinesOf(result) : [];
  const proposal = result ? proposalOf(result) : null;
  const integrity =
    result && (result.status === 'applied' || result.status === 'preview')
      ? result.integrity
      : undefined;
  const needsKey = isMissingProviderKey(error);
  const canTriggerPrompt =
    (intent.trim().length > 0 || attachments.readyFileIds.length > 0) &&
    busy === null &&
    !attachments.hasInFlight;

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

        <SourceAttachmentsBar
          items={attachments.items}
          pickerError={attachments.pickerError}
          disabled={busy !== null}
          onAttachDocuments={() => void attachments.attachDocuments()}
          onAttachImage={() => void attachments.attachImage()}
          onRetryItem={attachments.retryItem}
          onRemoveItem={attachments.removeItem}
        />

        <View style={styles.actions}>
          <Button
            label={t('presentations.agentDiscuss')}
            variant="secondary"
            icon="chatbubble-ellipses-outline"
            fullWidth={false}
            disabled={!canTriggerPrompt}
            loading={busy === 'discuss'}
            onPress={() => void run('discuss')}
            style={styles.action}
            testID="agent-discuss"
          />
          <Button
            label={t('presentations.agentDesign')}
            icon="sparkles-outline"
            fullWidth={false}
            disabled={!canTriggerPrompt}
            loading={busy === 'plan' || busy === 'design'}
            onPress={() => void run('plan')}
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
          <View style={styles.failures}>
            <AppText variant="small" tone="warning">
              {t('presentations.agentMissingKey')}
            </AppText>
            <Button
              label={t('settings.title')}
              variant="secondary"
              fullWidth={false}
              onPress={() => navigatePush(ROUTES.settings)}
              style={styles.apply}
              testID="agent-open-settings"
            />
          </View>
        ) : error ? (
          <View style={styles.failures}>
            <AppText variant="small" tone="danger">
              {error.message && error.message !== error.kind
                ? error.message
                : t(error.messageKey)}
            </AppText>
            {lastRequest ? (
              <Button
                label={t('common.retry')}
                variant="secondary"
                fullWidth={false}
                disabled={busy !== null}
                onPress={retryLast}
                style={styles.apply}
                testID="agent-retry"
              />
            ) : null}
          </View>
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
            {proposal ? (
              <View style={[styles.proposalCard, { borderColor: theme.border, backgroundColor: theme.surfaceSunken }]}>
                <AppText variant="small" style={styles.proposalTitle}>
                  {proposal.title || t('presentations.agentProposalTitle')}
                </AppText>
                <AppText variant="caption" tone="muted">
                  {proposal.summary}
                </AppText>
                <Button
                  label={t('presentations.agentApplyProposal')}
                  icon="sparkles-outline"
                  fullWidth={false}
                  disabled={busy !== null}
                  onPress={() => void run('plan', undefined, proposal.intent)}
                  style={styles.apply}
                  testID="agent-apply-proposal"
                />
              </View>
            ) : null}
          </View>
        ) : null}

        {result && step === 'preview' ? (
          <View style={styles.result}>
            <View style={styles.resultHeader}>
              <Badge
                label={t('presentations.agentPending', { count: pending.length })}
                tone="accent"
              />
              {integrity && typeof integrity.slideCount === 'number' ? (
                <Badge
                  label={
                    integrity.blockingCount === 0 && !integrity.warningCount
                      ? t('presentations.agentQualityOk', { count: integrity.slideCount })
                      : t('presentations.agentQualityWarn', {
                          count: (integrity.blockingCount ?? 0) + (integrity.warningCount ?? 0),
                        })
                  }
                  tone={integrity.blockingCount ? 'warning' : 'info'}
                />
              ) : null}
            </View>
            {summaryLines.map((line, idx) => (
              <AppText key={`preview-${idx}`} variant="body">
                {line}
              </AppText>
            ))}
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
            <View style={styles.resultHeader}>
              <Badge label={t('presentations.saved')} tone="success" />
              {integrity && typeof integrity.slideCount === 'number' ? (
                <Badge
                  label={
                    integrity.blockingCount === 0 && !integrity.warningCount
                      ? t('presentations.agentQualityOk', { count: integrity.slideCount })
                      : t('presentations.agentQualityWarn', {
                          count: (integrity.blockingCount ?? 0) + (integrity.warningCount ?? 0),
                        })
                  }
                  tone={integrity.blockingCount ? 'warning' : 'success'}
                />
              ) : null}
            </View>
            {summaryLines.map((line, idx) => (
              <AppText key={`applied-${idx}`} variant="body">
                {line}
              </AppText>
            ))}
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
  resultHeader: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  proposalCard: {
    gap: spacing.xs,
    padding: spacing.sm,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  proposalTitle: { fontWeight: '600' },
  apply: { alignSelf: 'flex-start', minWidth: 160 },
});
