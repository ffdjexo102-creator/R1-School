/**
 * Study Assistant tab — mobile-first chatbot against R1's `/api/ai/chat`
 * with ChatGPT-inspired conversation rhythm, Markdown formatting, shared
 * cross-device sessions (`ai_conversations`/`ai_messages`), collapsible persona
 * selector, camera/gallery/PDF attachments, and unified keyboard overlap control.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { Image } from 'expo-image';
import * as WebBrowser from 'expo-web-browser';

import {
  AppText,
  Badge,
  Button,
  Card,
  Icon,
  Screen,
  Spinner,
} from '@/design/components';
import { useTheme } from '@/design/theme';
import { hitTarget, radius, spacing } from '@/design/tokens';
import { AssistantMarkdown } from '@/features/assistant/AssistantMarkdown';
import { streamTutorChat } from '@/features/assistant/chat-stream';
import {
  classifyAssistantError,
  planRegenerateTurn,
  type AssistantErrorState,
} from '@/features/assistant/error-state';
import {
  normalizePersona,
  PERSONA_LABEL_KEYS,
  SessionsSheet,
  type AssistantPersona,
} from '@/features/assistant/SessionsSheet';
import { useKeyboardOverlap } from '@/features/assistant/useKeyboardOverlap';
import { useAuth } from '@/lib/auth/AuthProvider';
import type { MessageKey } from '@/lib/i18n/messages';
import { useI18n } from '@/lib/i18n/provider';
import {
  captureImageWithCamera,
  copyTextToClipboard,
  imageUriToDataUrl,
  pickImageFromLibrary,
  pickPdfAsDataUrl,
} from '@/lib/native/media';
import {
  createAiConversation,
  deleteAiConversation,
  deriveSessionTitle,
  getAiMessages,
  listAiConversations,
  renameAiConversation,
  saveAiMessage,
  type TutorConversation,
  type TutorMessageRow,
} from '@/lib/supabase/ai-tutor';
import { API_ORIGIN, IS_API_ORIGIN_CONFIGURED } from '@/lib/supabase/env';

export interface MessageAttachment {
  id: string;
  kind: 'image' | 'pdf';
  name: string;
  dataUrl?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  attachments?: MessageAttachment[];
  streaming?: boolean;
  stopped?: boolean;
  persisted?: boolean;
}

type ApiContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string } }
  | { type: 'pdf_url'; pdf_url: { url: string } };

const PERSONAS: { value: AssistantPersona; labelKey: MessageKey }[] = [
  { value: 'tutor', labelKey: 'assistant.persona.tutor' },
  { value: 'math_physics', labelKey: 'assistant.persona.math' },
  { value: 'coding', labelKey: 'assistant.persona.coding' },
  { value: 'socratic', labelKey: 'assistant.persona.socratic' },
  { value: 'translator', labelKey: 'assistant.persona.translator' },
];

export function buildApiMessageContent(msg: ChatMessage): string | ApiContentPart[] {
  const partsList = (msg.attachments ?? []).filter((att) => Boolean(att.dataUrl));
  if (partsList.length === 0) return msg.content;
  const parts: ApiContentPart[] = [];
  if (msg.content.trim()) {
    parts.push({ type: 'text', text: msg.content });
  }
  for (const att of partsList) {
    if (!att.dataUrl) continue;
    if (att.kind === 'image') {
      parts.push({ type: 'image_url', image_url: { url: att.dataUrl } });
    } else {
      parts.push({ type: 'pdf_url', pdf_url: { url: att.dataUrl } });
    }
  }
  return parts.length > 0 ? parts : msg.content;
}

function mapSavedMessage(row: TutorMessageRow): ChatMessage | null {
  if (row.role !== 'user' && row.role !== 'assistant') return null;
  const meta = row.metadata ?? {};
  const attachments: MessageAttachment[] = [];
  if (Array.isArray(meta.images)) {
    meta.images.forEach((url, idx) => {
      if (typeof url === 'string' && url) {
        attachments.push({ id: `${row.id}-img-${idx}`, kind: 'image', name: `Image ${idx + 1}`, dataUrl: url });
      }
    });
  }
  if (Array.isArray(meta.documents)) {
    meta.documents.forEach((doc, idx) => {
      if (doc && typeof doc === 'object' && typeof (doc as { name?: unknown }).name === 'string') {
        attachments.push({
          id: `${row.id}-doc-${idx}`,
          kind: 'pdf',
          name: (doc as { name: string }).name,
        });
      }
    });
  }
  return {
    id: row.id,
    role: row.role,
    content: row.content,
    attachments: attachments.length > 0 ? attachments : undefined,
    persisted: true,
  };
}

export default function AssistantScreen() {
  const { t, direction } = useI18n();
  const theme = useTheme().theme;
  const { user, signOut } = useAuth();
  const listRef = useRef<FlatList<ChatMessage>>(null);
  const busyRef = useRef(false);
  const loadSeqRef = useRef(0);
  const activeAbortRef = useRef<AbortController | null>(null);
  const isNearBottomRef = useRef(true);

  const { containerRef, keyboardOverlap, keyboardVisible, onContainerLayout } =
    useKeyboardOverlap(true);

  const [persona, setPersona] = useState<AssistantPersona>('tutor');
  const [personaPickerOpen, setPersonaPickerOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [draft, setDraft] = useState('');
  const [attachments, setAttachments] = useState<MessageAttachment[]>([]);
  const [busy, setBusy] = useState(false);
  const [errorState, setErrorState] = useState<AssistantErrorState | null>(null);
  const [welcomeRequired, setWelcomeRequired] = useState(false);
  const [showScrollBottom, setShowScrollBottom] = useState(false);

  const [conversations, setConversations] = useState<TutorConversation[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [sessionsOpen, setSessionsOpen] = useState(false);
  const [sessionsLoading, setSessionsLoading] = useState(false);
  const [sessionsError, setSessionsError] = useState<string | null>(null);
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [attachMenuOpen, setAttachMenuOpen] = useState(false);

  const userId = user?.id ?? null;
  const prevUserIdRef = useRef<string | null>(userId);

  // Clear all in-memory chat state when switching accounts or signing out.
  useEffect(() => {
    if (prevUserIdRef.current !== userId) {
      prevUserIdRef.current = userId;
      activeAbortRef.current?.abort();
      activeAbortRef.current = null;
      busyRef.current = false;
      loadSeqRef.current += 1;
      setActiveConversationId(null);
      setConversations([]);
      setMessages([]);
      setDraft('');
      setAttachments([]);
      setErrorState(null);
      setSessionsError(null);
      setWelcomeRequired(false);
      setLoadingMessages(false);
      setPersonaPickerOpen(false);
      setShowScrollBottom(false);
      setBusy(false);
    }
  }, [userId]);

  const scrollToBottom = useCallback((animated = true) => {
    listRef.current?.scrollToEnd({ animated });
    isNearBottomRef.current = true;
    setShowScrollBottom(false);
  }, []);

  useEffect(() => {
    if (keyboardVisible && isNearBottomRef.current && messages.length > 0) {
      const timer = setTimeout(() => scrollToBottom(true), 60);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [keyboardVisible, messages.length, scrollToBottom]);

  const refreshSessions = useCallback(async () => {
    if (!userId) {
      setConversations([]);
      setSessionsError(null);
      return;
    }
    setSessionsLoading(true);
    setSessionsError(null);
    try {
      const list = await listAiConversations();
      setConversations(list);
    } catch (thrown) {
      setSessionsError(thrown instanceof Error ? thrown.message : t('assistant.loadSessionsError'));
    } finally {
      setSessionsLoading(false);
    }
  }, [t, userId]);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    void listAiConversations()
      .then((list) => {
        if (!cancelled) {
          setConversations(list);
          setSessionsError(null);
        }
      })
      .catch((thrown: unknown) => {
        if (!cancelled) {
          setSessionsError(
            thrown instanceof Error ? thrown.message : t('assistant.loadSessionsError'),
          );
        }
      });
    return () => {
      cancelled = true;
    };
  }, [t, userId]);

  const visibleConversations = useMemo(
    () => (userId ? conversations : []),
    [conversations, userId],
  );

  const activeConversation = useMemo(
    () => visibleConversations.find((c) => c.id === activeConversationId) ?? null,
    [activeConversationId, visibleConversations],
  );

  const stopGeneration = useCallback(() => {
    activeAbortRef.current?.abort();
    activeAbortRef.current = null;
  }, []);

  const reset = useCallback(() => {
    stopGeneration();
    loadSeqRef.current += 1;
    setActiveConversationId(null);
    setMessages([]);
    setDraft('');
    setAttachments([]);
    setErrorState(null);
    setWelcomeRequired(false);
    setLoadingMessages(false);
    setPersonaPickerOpen(false);
    setShowScrollBottom(false);
  }, [stopGeneration]);

  const openSession = useCallback(
    async (conv: TutorConversation) => {
      stopGeneration();
      setSessionsOpen(false);
      setPersonaPickerOpen(false);
      const seq = ++loadSeqRef.current;
      setActiveConversationId(conv.id);
      setPersona(normalizePersona(conv.persona));
      setMessages([]);
      setDraft('');
      setAttachments([]);
      setErrorState(null);
      setWelcomeRequired(false);
      setLoadingMessages(true);
      try {
        const rows = await getAiMessages(conv.id);
        if (seq !== loadSeqRef.current) return;
        const mapped = rows
          .map(mapSavedMessage)
          .filter((msg): msg is ChatMessage => msg !== null);
        setMessages(mapped);
        isNearBottomRef.current = true;
        setShowScrollBottom(false);
      } catch (thrown) {
        if (seq === loadSeqRef.current) {
          setErrorState({
            kind: 'retryable',
            message: thrown instanceof Error ? thrown.message : t('assistant.loadSessionsError'),
          });
        }
      } finally {
        if (seq === loadSeqRef.current) setLoadingMessages(false);
      }
    },
    [stopGeneration, t],
  );

  const handleRenameSession = useCallback(async (id: string, title: string) => {
    const clean = title.trim();
    if (!clean) return;
    setConversations((prev) => prev.map((c) => (c.id === id ? { ...c, title: clean } : c)));
    try {
      await renameAiConversation(id, clean);
    } catch {
      void refreshSessions();
    }
  }, [refreshSessions]);

  const handleDeleteSession = useCallback(
    async (id: string) => {
      setConversations((prev) => prev.filter((c) => c.id !== id));
      if (activeConversationId === id) reset();
      try {
        await deleteAiConversation(id);
      } catch {
        void refreshSessions();
      }
    },
    [activeConversationId, refreshSessions, reset],
  );

  const attachImage = useCallback(
    async (source: 'camera' | 'gallery') => {
      if (attachments.length >= 4 || busyRef.current) return;
      try {
        const picked =
          source === 'camera' ? await captureImageWithCamera() : await pickImageFromLibrary();
        if (!picked) return;
        const dataUrl = await imageUriToDataUrl(picked.uri, picked.mimeType);
        setAttachments((prev) => [
          ...prev,
          { id: `${Date.now()}-${prev.length}`, kind: 'image', name: picked.fileName, dataUrl },
        ]);
        setErrorState(null);
      } catch (thrown) {
        if (thrown instanceof Error && thrown.message === 'ATTACHMENT_TOO_LARGE') {
          setErrorState({ kind: 'forbidden', message: t('assistant.attachmentLimit') });
        } else {
          setErrorState({ kind: 'forbidden', message: t('error.unknown') });
        }
      }
    },
    [attachments.length, t],
  );

  const attachPdf = useCallback(async () => {
    if (attachments.length >= 4 || busyRef.current) return;
    try {
      const picked = await pickPdfAsDataUrl();
      if (!picked) return;
      setAttachments((prev) => [
        ...prev,
        { id: `${Date.now()}-${prev.length}`, kind: 'pdf', name: picked.name, dataUrl: picked.dataUrl },
      ]);
      setErrorState(null);
    } catch (thrown) {
      if (thrown instanceof Error && thrown.message === 'ATTACHMENT_TOO_LARGE') {
        setErrorState({ kind: 'forbidden', message: t('assistant.attachmentLimit') });
      } else {
        setErrorState({ kind: 'forbidden', message: t('error.unknown') });
      }
    }
  }, [attachments.length, t]);

  const runCompletionTurn = useCallback(
    async (historyForTurn: ChatMessage[], persistUserTurn?: ChatMessage) => {
      const controller = new AbortController();
      const turnSeq = loadSeqRef.current;
      const streamingId = `a-${Date.now()}`;
      const hasAttachments = historyForTurn.some((m) => (m.attachments?.length ?? 0) > 0);

      activeAbortRef.current = controller;
      busyRef.current = true;
      setPersonaPickerOpen(false);
      setErrorState(null);
      setWelcomeRequired(false);
      setBusy(true);

      // Immediately mount live streaming assistant message ("Connecting...")
      // while launching session persistence in parallel so AI never waits on DB.
      setMessages([
        ...historyForTurn,
        { id: streamingId, role: 'assistant', content: '', streaming: true },
      ]);

      const ensureConvPromise: Promise<string | null> = activeConversationId
        ? Promise.resolve(activeConversationId)
        : userId
          ? (() => {
              const seedMsg = historyForTurn[historyForTurn.length - 1];
              const titleSeed = seedMsg?.content || seedMsg?.attachments?.[0]?.name || '';
              return createAiConversation({
                userId,
                title: deriveSessionTitle(titleSeed, t('assistant.untitledSession')),
                persona,
              })
                .then((created) => {
                  if (loadSeqRef.current === turnSeq) {
                    setActiveConversationId(created.id);
                    setConversations((prev) => [
                      created,
                      ...prev.filter((c) => c.id !== created.id),
                    ]);
                  }
                  return created.id;
                })
                .catch(() => null);
            })()
          : Promise.resolve(null);

      const persistedImages = (persistUserTurn?.attachments ?? [])
        .filter((att) => att.kind === 'image' && Boolean(att.dataUrl))
        .map((att) => att.dataUrl as string);
      const persistedDocs = (persistUserTurn?.attachments ?? [])
        .filter((att) => att.kind === 'pdf')
        .map((att) => ({ name: att.name, kind: 'pdf' as const, size: 0 }));

      const persistMessages = (finalText: string) => {
        if (!finalText.trim()) return;
        void ensureConvPromise
          .then(async (convId) => {
            if (!convId || loadSeqRef.current !== turnSeq) return;
            if (persistUserTurn) {
              const savedUser = await saveAiMessage(
                convId,
                {
                  role: 'user',
                  content:
                    persistUserTurn.content ||
                    ((persistUserTurn.attachments?.length ?? 0) > 0 ? '[Attachment]' : ''),
                  metadata: {
                    ...(persistedImages.length ? { images: persistedImages } : {}),
                    ...(persistedDocs.length ? { documents: persistedDocs } : {}),
                  },
                },
                { persona },
              )
                .then(() => true)
                .catch(() => false);
              if (savedUser && loadSeqRef.current === turnSeq) {
                setMessages((prev) =>
                  prev.map((m) => (m.id === persistUserTurn.id ? { ...m, persisted: true } : m)),
                );
              }
            }
            const savedAssistant = await saveAiMessage(
              convId,
              { role: 'assistant', content: finalText },
              { persona },
            )
              .then(() => true)
              .catch(() => false);
            if (savedAssistant && loadSeqRef.current === turnSeq) {
              setMessages((prev) =>
                prev.map((m) => (m.id === streamingId ? { ...m, persisted: true } : m)),
              );
            }
            const nowIso = new Date().toISOString();
            setConversations((prev) => {
              const updated = prev.map((c) =>
                c.id === convId ? { ...c, persona, updated_at: nowIso } : c,
              );
              return [...updated].sort(
                (a, b) => new Date(b.updated_at).getTime() - new Date(a.updated_at).getTime(),
              );
            });
          })
          .catch(() => undefined);
      };

      try {
        const outcome = await streamTutorChat({
          persona,
          hasAttachments,
          signal: controller.signal,
          messages: historyForTurn.map((message) => ({
            role: message.role,
            content: buildApiMessageContent(message),
          })),
          onToken: (accumulated) => {
            if (loadSeqRef.current !== turnSeq) return;
            setMessages((prev) =>
              prev.map((m) => (m.id === streamingId ? { ...m, content: accumulated } : m)),
            );
          },
        });

        if (loadSeqRef.current !== turnSeq) return;

        if (outcome.aborted) {
          const partial = outcome.text.trim();
          setMessages((prev) =>
            prev.map((m) =>
              m.id === streamingId
                ? {
                    ...m,
                    content: partial || t('assistant.stopped'),
                    streaming: false,
                    stopped: true,
                  }
                : m,
            ),
          );
          if (partial) persistMessages(partial);
          return;
        }

        const reply = outcome.text.trim();
        if (!reply) throw new Error(t('assistant.error'));

        setMessages((prev) =>
          prev.map((m) => (m.id === streamingId ? { ...m, content: reply, streaming: false } : m)),
        );
        persistMessages(reply);
      } catch (thrown) {
        if (loadSeqRef.current !== turnSeq) return;
        setMessages((prev) => prev.filter((m) => m.id !== streamingId || m.content.trim().length > 0));
        if (controller.signal.aborted) {
          setMessages((prev) => [
            ...prev.filter((m) => m.id !== streamingId),
            { id: streamingId, role: 'assistant', content: t('assistant.stopped'), stopped: true },
          ]);
        } else {
          const classified = classifyAssistantError(thrown, t);
          if (classified.welcomeRequired) {
            setWelcomeRequired(true);
            setErrorState(null);
          } else {
            setErrorState(classified.errorState);
          }
        }
      } finally {
        if (activeAbortRef.current === controller) activeAbortRef.current = null;
        busyRef.current = false;
        setBusy(false);
      }
    },
    [activeConversationId, persona, t, userId],
  );

  const sendPrompt = useCallback(
    async (overridePrompt?: string) => {
      const text = (overridePrompt ?? draft).trim();
      const outgoingAttachments = overridePrompt ? [] : attachments;
      if ((!text && outgoingAttachments.length === 0) || busyRef.current || !IS_API_ORIGIN_CONFIGURED) {
        return;
      }

      const userMessage: ChatMessage = {
        id: `u-${Date.now()}`,
        role: 'user',
        content: text,
        attachments: outgoingAttachments.length > 0 ? outgoingAttachments : undefined,
        persisted: false,
      };
      const next = [...messages, userMessage];

      isNearBottomRef.current = true;
      setShowScrollBottom(false);
      setMessages(next);
      if (!overridePrompt) {
        setDraft('');
        setAttachments([]);
      }
      await runCompletionTurn(next, userMessage);
    },
    [attachments, draft, messages, runCompletionTurn],
  );

  const regenerateLast = useCallback(async () => {
    if (busyRef.current || messages.length === 0 || !IS_API_ORIGIN_CONFIGURED) return;
    const plan = planRegenerateTurn(messages);
    if (!plan) return;
    setMessages(plan.truncated);
    isNearBottomRef.current = true;
    await runCompletionTurn(plan.truncated, plan.userToPersist);
  }, [messages, runCompletionTurn]);

  const handleListScroll = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent;
    const distanceFromBottom =
      contentSize.height - (contentOffset.y + layoutMeasurement.height);
    const nearBottom = distanceFromBottom <= 80;
    isNearBottomRef.current = nearBottom;
    setShowScrollBottom(!nearBottom && contentSize.height > layoutMeasurement.height + 80);
  }, []);

  const canSend = (draft.trim().length > 0 || attachments.length > 0) && !busy;
  const headerTitle = activeConversation?.title || t('assistant.title');
  const starterPrompts = [
    t('assistant.promptExplain'),
    t('assistant.promptSolve'),
    t('assistant.promptQuiz'),
  ];

  const lastAssistantId = useMemo(() => {
    for (let i = messages.length - 1; i >= 0; i -= 1) {
      if (messages[i].role === 'assistant') return messages[i].id;
    }
    return null;
  }, [messages]);

  return (
    <Screen
      edges={['top']}
      padded={false}
      keyboard={false}
      contentContainerStyle={styles.screenContent}>
      <View
        ref={containerRef}
        onLayout={onContainerLayout}
        style={[styles.chatRoot, { paddingBottom: keyboardOverlap }]}>
        {/* Minimal ChatGPT-grade Header */}
        <View
          style={[
            styles.topBar,
            {
              flexDirection: direction.row,
              backgroundColor: theme.surface,
              borderBottomColor: theme.border,
            },
          ]}>
          <Pressable
            onPress={() => {
              setSessionsOpen(true);
              if (!sessionsLoading && visibleConversations.length === 0) void refreshSessions();
            }}
            accessibilityRole="button"
            accessibilityLabel={t('assistant.sessions')}
            hitSlop={6}
            style={({ pressed }) => [
              styles.iconCircle,
              { backgroundColor: theme.surfaceSunken, opacity: pressed ? 0.7 : 1 },
            ]}>
            <Icon name="menu-outline" size={20} color={theme.text} />
            {visibleConversations.length > 0 ? (
              <View style={[styles.countDot, { backgroundColor: theme.accent }]} />
            ) : null}
          </Pressable>

          <Pressable
            onPress={() => setPersonaPickerOpen((prev) => !prev)}
            accessibilityRole="button"
            accessibilityLabel={t('assistant.personaLabel')}
            style={({ pressed }) => [styles.titleCenter, { opacity: pressed ? 0.75 : 1 }]}>
            <AppText variant="bodyStrong" numberOfLines={1} align="center">
              {headerTitle}
            </AppText>
            <View style={[styles.personaTriggerRow, { flexDirection: direction.row }]}>
              <AppText variant="caption" style={{ color: theme.accentText, fontWeight: '600' }}>
                {t(PERSONA_LABEL_KEYS[persona])}
              </AppText>
              <Icon
                name={personaPickerOpen ? 'chevron-up-outline' : 'chevron-down-outline'}
                size={13}
                color={theme.accentText}
              />
            </View>
          </Pressable>

          <Pressable
            onPress={reset}
            disabled={!activeConversationId && messages.length === 0 && !draft && attachments.length === 0 && !busy}
            accessibilityRole="button"
            accessibilityLabel={t('assistant.newConversation')}
            hitSlop={6}
            style={({ pressed }) => [
              styles.iconCircle,
              {
                backgroundColor: theme.surfaceSunken,
                opacity:
                  pressed
                    ? 0.7
                    : !activeConversationId && messages.length === 0 && !draft && attachments.length === 0 && !busy
                      ? 0.4
                      : 1,
              },
            ]}>
            <Icon name="create-outline" size={19} color={theme.text} />
          </Pressable>
        </View>

        {/* Collapsible Persona Selector Drawer (hidden when typing to save vertical space) */}
        {personaPickerOpen ? (
          <View
            style={[
              styles.personaDrawer,
              { backgroundColor: theme.surface, borderBottomColor: theme.border },
            ]}>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={[styles.personaStrip, { flexDirection: direction.row }]}>
              {PERSONAS.map((opt) => {
                const active = opt.value === persona;
                return (
                  <Pressable
                    key={opt.value}
                    onPress={() => {
                      setPersona(opt.value);
                      setPersonaPickerOpen(false);
                    }}
                    accessibilityRole="button"
                    accessibilityState={{ selected: active }}
                    style={({ pressed }) => [
                      styles.personaPill,
                      {
                        backgroundColor: active ? theme.accentSoft : theme.surfaceSunken,
                        borderColor: active ? theme.accent : theme.border,
                        opacity: pressed ? 0.8 : 1,
                      },
                    ]}>
                    <AppText
                      variant="caption"
                      style={{
                        color: active ? theme.accentText : theme.textMuted,
                        fontWeight: active ? '600' : '500',
                      }}>
                      {t(opt.labelKey)}
                    </AppText>
                  </Pressable>
                );
              })}
            </ScrollView>
          </View>
        ) : null}

        {!IS_API_ORIGIN_CONFIGURED ? (
          <View style={styles.stateWrap}>
            <Card style={styles.stateCard}>
              <AppText variant="subheading">{t('assistant.unavailableTitle')}</AppText>
              <AppText variant="small" tone="muted">
                {t('assistant.unavailableBody')}
              </AppText>
            </Card>
          </View>
        ) : (
          <>
            <View style={styles.listArea}>
              {loadingMessages ? (
                <View style={styles.stateWrap}>
                  <Spinner label={t('common.loading')} />
                </View>
              ) : (
                <FlatList
                  ref={listRef}
                  data={messages}
                  keyExtractor={(item) => item.id}
                  style={styles.flex}
                  contentContainerStyle={styles.messages}
                  keyboardDismissMode="on-drag"
                  keyboardShouldPersistTaps="handled"
                  contentInsetAdjustmentBehavior="never"
                  showsVerticalScrollIndicator={false}
                  onScroll={handleListScroll}
                  scrollEventThrottle={32}
                  onContentSizeChange={() => {
                    if (isNearBottomRef.current) {
                      listRef.current?.scrollToEnd({ animated: false });
                    }
                  }}
                  ListHeaderComponent={
                    welcomeRequired ? (
                      <Card style={[styles.stateCard, styles.welcomeCard]}>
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
                    ) : undefined
                  }
                  ListEmptyComponent={
                    <View style={styles.emptyHero}>
                      <View style={[styles.heroIcon, { backgroundColor: theme.accentSoft }]}>
                        <Icon name="sparkles-outline" size={24} color={theme.accentText} />
                      </View>
                      <AppText variant="heading" align="center">
                        {t('assistant.emptyTitle')}
                      </AppText>
                      <AppText variant="small" tone="muted" align="center" style={styles.heroBody}>
                        {t('assistant.emptyBody')}
                      </AppText>

                      <View style={styles.starters}>
                        {starterPrompts.map((prompt) => (
                          <Card
                            key={prompt}
                            onPress={() => void sendPrompt(prompt)}
                            style={styles.starterCard}>
                            <View style={[styles.starterRow, { flexDirection: direction.row }]}>
                              <AppText variant="small" style={styles.flex}>
                                {prompt}
                              </AppText>
                              <Icon name="arrow-forward-outline" size={16} color={theme.textFaint} />
                            </View>
                          </Card>
                        ))}
                      </View>

                      {visibleConversations.length > 0 ? (
                        <Pressable
                          onPress={() => setSessionsOpen(true)}
                          accessibilityRole="button"
                          style={({ pressed }) => [
                            styles.recentBtn,
                            {
                              flexDirection: direction.row,
                              backgroundColor: theme.surface,
                              borderColor: theme.borderStrong,
                              opacity: pressed ? 0.75 : 1,
                            },
                          ]}>
                          <Icon name="time-outline" size={16} color={theme.accentText} />
                          <AppText variant="smallStrong" style={{ color: theme.accentText }}>
                            {t('assistant.recentSessions')} ({visibleConversations.length})
                          </AppText>
                        </Pressable>
                      ) : null}
                    </View>
                  }
                  renderItem={({ item }) => (
                    <MessageRow
                      message={item}
                      canRegenerate={!busy && item.id === lastAssistantId}
                      onRegenerate={() => void regenerateLast()}
                    />
                  )}
                  ListFooterComponent={
                    <View style={styles.listFooter}>
                      {busy && !messages.some((m) => m.streaming) ? (
                        <View style={[styles.thinkingRow, { flexDirection: direction.row }]}>
                          <ActivityIndicator size="small" color={theme.accent} />
                          <AppText variant="small" tone="muted">
                            {t('assistant.thinking')}
                          </AppText>
                        </View>
                      ) : null}
                      {messages.length > 0 ? (
                        <AppText variant="caption" tone="faint" style={styles.disclaimer}>
                          {t('assistant.disclaimer')}
                        </AppText>
                      ) : null}
                    </View>
                  }
                />
              )}

              {showScrollBottom ? (
                <Pressable
                  onPress={() => scrollToBottom(true)}
                  accessibilityRole="button"
                  accessibilityLabel={t('assistant.scrollToBottom')}
                  style={({ pressed }) => [
                    styles.scrollFab,
                    {
                      backgroundColor: theme.surfaceRaised,
                      borderColor: theme.borderStrong,
                      opacity: pressed ? 0.8 : 1,
                    },
                  ]}>
                  <Icon name="chevron-down-outline" size={18} color={theme.text} />
                </Pressable>
              ) : null}
            </View>

            {errorState ? (
              <View style={styles.errorWrap}>
                <View
                  style={[
                    styles.errorBanner,
                    {
                      flexDirection: direction.row,
                      backgroundColor: theme.dangerSoft,
                      borderColor: theme.danger,
                    },
                  ]}>
                  <AppText variant="small" tone="danger" style={styles.flex}>
                    {errorState.message}
                  </AppText>
                  {errorState.kind === 'retryable' ? (
                    <Pressable
                      onPress={() => void regenerateLast()}
                      accessibilityRole="button"
                      accessibilityLabel={t('common.retry')}
                      hitSlop={8}>
                      <AppText variant="smallStrong" tone="danger">
                        {t('common.retry')}
                      </AppText>
                    </Pressable>
                  ) : errorState.kind === 'reauth' ? (
                    <Pressable
                      onPress={() => void signOut()}
                      accessibilityRole="button"
                      accessibilityLabel={t('assistant.signInAgain')}
                      hitSlop={8}>
                      <AppText variant="smallStrong" tone="danger">
                        {t('assistant.signInAgain')}
                      </AppText>
                    </Pressable>
                  ) : errorState.kind === 'ai_config' && API_ORIGIN ? (
                    <Pressable
                      onPress={() => void WebBrowser.openBrowserAsync(`${API_ORIGIN}/settings`)}
                      accessibilityRole="button"
                      accessibilityLabel={t('assistant.openAiSettings')}
                      hitSlop={8}>
                      <AppText variant="smallStrong" tone="danger">
                        {t('assistant.openAiSettings')}
                      </AppText>
                    </Pressable>
                  ) : (
                    <Pressable
                      onPress={() => setErrorState(null)}
                      accessibilityRole="button"
                      accessibilityLabel={t('common.close')}
                      hitSlop={8}>
                      <Icon name="close-outline" size={16} color={theme.danger} />
                    </Pressable>
                  )}
                </View>
              </View>
            ) : null}

            {/* Compact WhatsApp-inspired R1 Composer pinned cleanly above keyboard */}
            <View
              style={[
                styles.composerOuter,
                {
                  borderTopColor: theme.border,
                  backgroundColor: theme.background,
                  paddingBottom: keyboardVisible ? spacing.xs : spacing.xs,
                },
              ]}>
              {attachMenuOpen ? (
                <View style={[styles.attachDrawer, { flexDirection: direction.row }]}>
                  <Pressable
                    onPress={() => {
                      setAttachMenuOpen(false);
                      void attachImage('camera');
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={t('common.camera')}
                    style={({ pressed }) => [
                      styles.attachActionPill,
                      {
                        flexDirection: direction.row,
                        backgroundColor: theme.surface,
                        borderColor: theme.borderStrong,
                        opacity: pressed ? 0.75 : 1,
                      },
                    ]}>
                    <Icon name="camera-outline" size={16} color={theme.accentText} />
                    <AppText variant="caption">{t('common.camera')}</AppText>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setAttachMenuOpen(false);
                      void attachImage('gallery');
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={t('assistant.attachImage')}
                    style={({ pressed }) => [
                      styles.attachActionPill,
                      {
                        flexDirection: direction.row,
                        backgroundColor: theme.surface,
                        borderColor: theme.borderStrong,
                        opacity: pressed ? 0.75 : 1,
                      },
                    ]}>
                    <Icon name="images-outline" size={16} color={theme.accentText} />
                    <AppText variant="caption">{t('common.gallery')}</AppText>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      setAttachMenuOpen(false);
                      void attachPdf();
                    }}
                    accessibilityRole="button"
                    accessibilityLabel={t('assistant.attachPdf')}
                    style={({ pressed }) => [
                      styles.attachActionPill,
                      {
                        flexDirection: direction.row,
                        backgroundColor: theme.surface,
                        borderColor: theme.borderStrong,
                        opacity: pressed ? 0.75 : 1,
                      },
                    ]}>
                    <Icon name="document-outline" size={16} color={theme.accentText} />
                    <AppText variant="caption">PDF</AppText>
                  </Pressable>
                </View>
              ) : null}

              {attachments.length > 0 ? (
                <View style={[styles.attachmentBar, { flexDirection: direction.row }]}>
                  {attachments.map((att) => (
                    <View
                      key={att.id}
                      style={[
                        styles.attachmentChip,
                        { flexDirection: direction.row, backgroundColor: theme.surfaceSunken },
                      ]}>
                      {att.kind === 'image' && att.dataUrl ? (
                        <Image
                          source={{ uri: att.dataUrl }}
                          style={styles.stagedThumb}
                          contentFit="cover"
                        />
                      ) : (
                        <Icon name="document-outline" size={14} color={theme.info} />
                      )}
                      <AppText variant="caption" numberOfLines={1} style={styles.attName}>
                        {att.name}
                      </AppText>
                      <Pressable
                        onPress={() =>
                          setAttachments((prev) => prev.filter((item) => item.id !== att.id))
                        }
                        accessibilityRole="button"
                        accessibilityLabel={t('common.remove')}
                        hitSlop={8}
                        style={styles.removeChipHit}>
                        <Icon name="close-outline" size={14} color={theme.textMuted} />
                      </Pressable>
                    </View>
                  ))}
                </View>
              ) : null}

              <View
                style={[
                  styles.composerPillRow,
                  {
                    flexDirection: direction.row,
                    backgroundColor: theme.surface,
                    borderColor: theme.borderStrong,
                  },
                ]}>
                <Pressable
                  onPress={() => setAttachMenuOpen((prev) => !prev)}
                  accessibilityRole="button"
                  accessibilityLabel={t('assistant.attachImage')}
                  accessibilityState={{ expanded: attachMenuOpen }}
                  hitSlop={6}
                  style={({ pressed }) => [
                    styles.toolHit,
                    {
                      backgroundColor: attachMenuOpen ? theme.accentSoft : theme.surfaceSunken,
                      opacity: pressed ? 0.75 : 1,
                    },
                  ]}>
                  <Icon
                    name={attachMenuOpen ? 'close-outline' : 'add'}
                    size={19}
                    color={attachMenuOpen ? theme.accentText : theme.textMuted}
                  />
                </Pressable>

                <TextInput
                  value={draft}
                  onChangeText={setDraft}
                  placeholder={t('assistant.placeholder')}
                  placeholderTextColor={theme.textFaint}
                  multiline
                  maxLength={8000}
                  accessibilityLabel={t('assistant.questionLabel')}
                  style={[
                    styles.composerInput,
                    { color: theme.text, textAlign: direction.textAlign },
                  ]}
                />

                {busy ? (
                  <Pressable
                    onPress={stopGeneration}
                    accessibilityRole="button"
                    accessibilityLabel={t('assistant.stop')}
                    style={({ pressed }) => [
                      styles.sendCircle,
                      { backgroundColor: theme.text, opacity: pressed ? 0.8 : 1 },
                    ]}>
                    <Icon name="stop" size={15} color={theme.background} />
                  </Pressable>
                ) : (
                  <Pressable
                    onPress={() => void sendPrompt()}
                    disabled={!canSend}
                    accessibilityRole="button"
                    accessibilityLabel={t('assistant.send')}
                    accessibilityState={{ disabled: !canSend, busy: false }}
                    style={({ pressed }) => [
                      styles.sendCircle,
                      {
                        backgroundColor: canSend ? theme.accent : theme.surfaceSunken,
                        opacity: pressed ? 0.8 : 1,
                      },
                    ]}>
                    <Icon
                      name="arrow-up"
                      size={18}
                      color={canSend ? theme.onAccent : theme.textFaint}
                    />
                  </Pressable>
                )}
              </View>
            </View>
          </>
        )}

        <SessionsSheet
          visible={sessionsOpen}
          conversations={visibleConversations}
          activeId={activeConversationId}
          loading={sessionsLoading}
          error={sessionsError}
          onClose={() => setSessionsOpen(false)}
          onRetry={() => void refreshSessions()}
          onNewChat={reset}
          onSelect={(conv) => void openSession(conv)}
          onRename={handleRenameSession}
          onDelete={handleDeleteSession}
        />
      </View>
    </Screen>
  );
}

function MessageRow({
  message,
  canRegenerate,
  onRegenerate,
}: {
  message: ChatMessage;
  canRegenerate: boolean;
  onRegenerate: () => void;
}) {
  const theme = useTheme().theme;
  const { t, direction } = useI18n();
  const [copied, setCopied] = useState(false);
  const copyTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const mine = message.role === 'user';

  useEffect(() => {
    return () => {
      if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
    };
  }, []);

  const handleCopy = () => {
    void copyTextToClipboard(message.content).then((ok) => {
      if (ok) {
        setCopied(true);
        if (copyTimerRef.current) clearTimeout(copyTimerRef.current);
        copyTimerRef.current = setTimeout(() => setCopied(false), 1600);
      }
    });
  };

  const imageAtts = (message.attachments ?? []).filter((a) => a.kind === 'image' && Boolean(a.dataUrl));
  const fileAtts = (message.attachments ?? []).filter((a) => a.kind !== 'image' || !a.dataUrl);

  if (mine) {
    return (
      <View
        style={[
          styles.userRow,
          { alignSelf: direction.isRtl ? 'flex-start' : 'flex-end' },
        ]}>
        <View
          style={[
            styles.userBubble,
            {
              backgroundColor: theme.surfaceSunken,
              borderColor: theme.border,
            },
          ]}>
          {imageAtts.length > 0 ? (
            <View style={[styles.imageGrid, { flexDirection: direction.row }]}>
              {imageAtts.map((img) => (
                <Image
                  key={img.id}
                  source={{ uri: img.dataUrl }}
                  style={styles.messageThumb}
                  contentFit="cover"
                />
              ))}
            </View>
          ) : null}

          {fileAtts.length > 0 ? (
            <View style={[styles.attBadges, { flexDirection: direction.row }]}>
              {fileAtts.map((att) => (
                <Badge key={att.id} label={att.name} tone={att.kind === 'pdf' ? 'info' : 'accent'} />
              ))}
            </View>
          ) : null}

          {message.content ? (
            <AppText variant="body" selectable>
              {message.content}
            </AppText>
          ) : null}
        </View>
      </View>
    );
  }

  return (
    <View style={styles.assistantRow}>
      <View style={[styles.assistantIdentity, { flexDirection: direction.row }]}>
        <View style={[styles.assistantBadge, { backgroundColor: theme.accentSoft }]}>
          <Icon name="sparkles" size={12} color={theme.accentText} />
        </View>
        <AppText variant="caption" tone="muted" style={styles.assistantLabel}>
          {t('assistant.tutor')}
        </AppText>
      </View>

      <View style={styles.assistantBody}>
        {message.content ? (
          <AssistantMarkdown content={message.content} />
        ) : (
          <View style={[styles.thinkingRow, { flexDirection: direction.row }]}>
            <ActivityIndicator size="small" color={theme.accent} />
            <AppText variant="small" tone="muted">
              {t('assistant.connecting')}
            </AppText>
          </View>
        )}

        {!message.streaming && message.content ? (
          <View style={[styles.assistantActions, { flexDirection: direction.row }]}>
            <Pressable
              onPress={handleCopy}
              accessibilityRole="button"
              accessibilityLabel={t('common.copy')}
              hitSlop={8}
              style={({ pressed }) => [styles.actionChip, { opacity: pressed ? 0.65 : 1 }]}>
              <Icon
                name={copied ? 'checkmark-outline' : 'copy-outline'}
                size={15}
                color={copied ? theme.accentText : theme.textMuted}
              />
              <AppText variant="caption" style={{ color: copied ? theme.accentText : theme.textMuted }}>
                {copied ? t('common.copied') : t('common.copy')}
              </AppText>
            </Pressable>

            {canRegenerate ? (
              <Pressable
                onPress={onRegenerate}
                accessibilityRole="button"
                accessibilityLabel={t('assistant.regenerate')}
                hitSlop={8}
                style={({ pressed }) => [styles.actionChip, { opacity: pressed ? 0.65 : 1 }]}>
                <Icon name="refresh-outline" size={15} color={theme.textMuted} />
                <AppText variant="caption" tone="muted">
                  {t('assistant.regenerate')}
                </AppText>
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  flex: { flex: 1 },
  screenContent: { flex: 1, paddingVertical: 0 },
  chatRoot: { flex: 1 },
  topBar: {
    minHeight: 46,
    paddingHorizontal: spacing.md,
    paddingVertical: 4,
    alignItems: 'center',
    gap: spacing.xs,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  countDot: {
    position: 'absolute',
    top: 9,
    right: 9,
    width: 7,
    height: 7,
    borderRadius: radius.pill,
  },
  titleCenter: {
    flex: 1,
    paddingHorizontal: spacing.xs,
    justifyContent: 'center',
    alignItems: 'center',
  },
  personaTriggerRow: {
    alignItems: 'center',
    gap: 3,
  },
  personaDrawer: {
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  personaStrip: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    gap: spacing.xs,
  },
  personaPill: {
    minHeight: 34,
    paddingHorizontal: spacing.md,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listArea: {
    flex: 1,
    position: 'relative',
  },
  stateWrap: {
    flex: 1,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.xl,
    justifyContent: 'center',
  },
  stateCard: { gap: spacing.sm },
  welcomeCard: { marginBottom: spacing.md },
  messages: {
    flexGrow: 1,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.sm,
    paddingBottom: spacing.md,
    gap: spacing.sm,
  },
  emptyHero: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: spacing.xl,
    gap: spacing.sm,
  },
  heroIcon: {
    width: 48,
    height: 48,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs,
  },
  heroBody: {
    maxWidth: 300,
    marginBottom: spacing.sm,
  },
  starters: {
    width: '100%',
    gap: spacing.xs,
  },
  starterCard: {
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.md,
  },
  starterRow: {
    alignItems: 'center',
    gap: spacing.sm,
  },
  recentBtn: {
    marginTop: spacing.sm,
    minHeight: hitTarget.min,
    paddingHorizontal: spacing.lg,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    gap: spacing.xs,
  },
  userRow: {
    maxWidth: '84%',
  },
  userBubble: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: 18,
    borderBottomRightRadius: 4,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 4,
  },
  assistantRow: {
    width: '100%',
    gap: spacing.xs,
  },
  assistantIdentity: {
    alignItems: 'center',
    gap: spacing.xs,
  },
  assistantBadge: {
    width: 22,
    height: 22,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  assistantLabel: {
    fontWeight: '600',
  },
  assistantBody: {
    paddingStart: 2,
    gap: spacing.sm,
  },
  assistantActions: {
    alignItems: 'center',
    gap: spacing.md,
    paddingTop: spacing.xxs,
  },
  actionChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingVertical: spacing.xs,
    paddingHorizontal: spacing.xs,
    minHeight: 32,
  },
  listFooter: {
    gap: spacing.sm,
    paddingTop: spacing.xs,
  },
  thinkingRow: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingVertical: spacing.xs,
  },
  imageGrid: {
    flexWrap: 'wrap',
    gap: spacing.xs,
  },
  messageThumb: {
    width: 140,
    height: 110,
    borderRadius: radius.md,
  },
  attBadges: { flexWrap: 'wrap', gap: spacing.xs },
  disclaimer: { marginTop: spacing.xs, textAlign: 'center' },
  scrollFab: {
    position: 'absolute',
    right: spacing.lg,
    bottom: spacing.md,
    width: 38,
    height: 38,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorWrap: { paddingHorizontal: spacing.md, paddingBottom: spacing.xs },
  errorBanner: {
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
  },
  composerOuter: {
    paddingHorizontal: spacing.sm,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    gap: 6,
  },
  attachDrawer: {
    flexWrap: 'wrap',
    gap: spacing.xs,
    paddingHorizontal: 2,
  },
  attachActionPill: {
    minHeight: 32,
    paddingHorizontal: spacing.sm,
    paddingVertical: 4,
    borderRadius: radius.pill,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    gap: 5,
  },
  composerPillRow: {
    alignItems: 'flex-end',
    borderWidth: StyleSheet.hairlineWidth,
    borderRadius: 22,
    paddingHorizontal: 6,
    paddingVertical: 4,
    gap: 6,
  },
  attachmentBar: {
    flexWrap: 'wrap',
    gap: spacing.xs,
    paddingHorizontal: 2,
  },
  attachmentChip: {
    alignItems: 'center',
    gap: spacing.xs,
    paddingStart: spacing.xs,
    paddingEnd: spacing.xs,
    paddingVertical: spacing.xxs,
    borderRadius: radius.md,
    maxWidth: '100%',
  },
  stagedThumb: {
    width: 24,
    height: 24,
    borderRadius: radius.xs,
  },
  attName: { maxWidth: 140 },
  removeChipHit: {
    width: 26,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  composerInput: {
    flex: 1,
    fontSize: 15,
    lineHeight: 20,
    minHeight: 34,
    maxHeight: 96,
    paddingVertical: 6,
    paddingHorizontal: 4,
  },
  toolHit: {
    width: 34,
    height: 34,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sendCircle: {
    width: 36,
    height: 36,
    borderRadius: radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
