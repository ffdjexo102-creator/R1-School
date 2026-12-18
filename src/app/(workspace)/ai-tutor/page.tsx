'use client';

import React, { useState, useRef, useEffect, Suspense, useCallback } from 'react';
import Link from 'next/link';
import { useSearchParams, useRouter } from 'next/navigation';
import {
  ArrowUp,
  ArrowLeft,
  Bot,
  BookOpenCheck,
  RotateCcw,
  Copy,
  Check,
  Download,
  Calculator,
  Code2,
  Hammer,
  HelpCircle,
  Globe2,
  Zap,
  Key,
  ExternalLink,
  BookOpen,
  Paperclip,
  FileText,
  X,
  MoreHorizontal,
  ChevronDown,
  Menu,
  SlidersHorizontal,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Select } from '@/components/ui/select';
import { ModelSelector } from '@/components/ai/ModelSelector';
import { useModelSelection } from '@/lib/ai/use-model-selection';
import { R1Error, R1Loading } from '@/components/r1/R1';
import { cn } from '@/lib/utils';
import { 
  GEMINI_MODELS, 
  SYSTEM_PERSONAS, 
  PersonaType, 
  PowerMode,
  POWER_PRESETS,
  getStoredPowerMode,
  setStoredPowerMode,
  sendGeminiStreamingMessage,
  trimChatHistoryForInference,
  buildChatContentParts,
  validateChatImage,
  MAX_IMAGES_PER_MESSAGE,
  ChatContentPart,
  ChatFileInput,
  type StreamDoneMeta,
  type TruncationReason,
} from '@/lib/ai/gemini';
import {
  CHAT_FILE_ACCEPT,
  MAX_DOCUMENTS_PER_MESSAGE,
  detectChatDocumentType,
  extractChatDocumentText,
  fileToDataUrl,
  resolveFileMimeType,
  validateChatDocument,
} from '@/lib/ai/documents';
import { GeminiSettingsModal } from '@/components/ai/GeminiSettingsModal';
import { MarkdownRenderer } from '@/components/ai/MarkdownRenderer';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/lib/i18n/provider';
import { detectContentDir } from '@/lib/i18n/direction';
import { useKeyboardOverlap } from '@/lib/hooks/useKeyboardOverlap';
import { useSmartBack } from '@/lib/hooks/useSmartBack';
import { TutorConversationPanel } from '@/components/ai/TutorConversationPanel';
import { WorkMode } from '@/features/work/WorkMode';
import { canAccessWorkBeta } from '@/lib/beta/beta-access';
import {
  TutorConversation,
  listAiConversations,
  getAiConversation,
  getAiMessages,
  createAiConversation,
  saveAiMessage,
  renameAiConversation,
  deleteAiConversation,
} from '@/lib/supabase/ai-tutor';

const CONTINUE_GENERATING_PROMPT =
  'Continue directly from where you stopped without repeating previous text.';

/** Batch streamed deltas into per-frame UI updates while rendering the first chunk immediately. */
function createChunkCoalescer(onFlush: (delta: string) => void) {
  let pendingDelta = '';
  let rafId: number | null = null;
  let renderedFirst = false;

  const flush = () => {
    if (rafId !== null && typeof cancelAnimationFrame === 'function') {
      cancelAnimationFrame(rafId);
      rafId = null;
    }
    if (!pendingDelta) return;
    const delta = pendingDelta;
    pendingDelta = '';
    onFlush(delta);
  };

  const push = (chunk: string) => {
    pendingDelta += chunk;
    if (!renderedFirst || typeof requestAnimationFrame !== 'function') {
      renderedFirst = true;
      flush();
      return;
    }
    if (rafId === null) {
      rafId = requestAnimationFrame(() => {
        rafId = null;
        flush();
      });
    }
  };

  return { push, flush };
}

interface Message {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  model?: string;
  tokensUsed?: number;
  truncated?: boolean;
  truncationReason?: TruncationReason;
  /** Image data URLs attached to this user message (display + API payload). */
  images?: string[];
  /** Documents attached to this user message (PDF / Word / text). */
  documents?: TutorDocumentMeta[];
}

/**
 * A document attached to a message. Persisted with the conversation so the
 * attachment survives a reload; PDFs keep only their identity (the bytes go
 * to the model, not to the database), extracted documents keep their text.
 */
interface TutorDocumentMeta {
  name: string;
  kind: 'pdf' | 'text';
  size: number;
  text?: string;
}

/** An attachment staged in the composer, before it is sent. */
interface TutorAttachment {
  id: string;
  name: string;
  size: number;
  kind: 'image' | 'pdf' | 'text';
  /** Data URL for images and PDFs (sent to the model as bytes). */
  dataUrl?: string;
  /** Plain text extracted locally from a Word / text document. */
  text?: string;
}

export default function AITutorPage() {
  return (
    <Suspense fallback={null}>
      <AITutorPageInner />
    </Suspense>
  );
}

function AITutorPageInner() {
  const { user } = useAuth();
  const { t } = useI18n();
  const router = useRouter();
  const searchParams = useSearchParams();
  const lessonContext = searchParams.get('lesson') || '';
  const lessonPart = searchParams.get('part') || '';

  const makeWelcomeMessage = (): Message => ({
    id: `msg_start_${Date.now()}`,
    role: 'assistant',
    content: `Hello ${user?.displayName?.split(' ')[0] || 'there'}! I am your R1 University Study Assistant powered by Google Gemini.\n\nSelect your persona or model in the composer below and ask any academic question. Responses are generated directly by Google Gemini inference engine.`,
    timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
    model: GEMINI_MODELS[0].id,
  });

  // The account's "tutor" model selection — shared with Quick AI, validated
  // server-side, persisted per feature. Gemini fallback only until it loads.
  const tutorModels = useModelSelection('tutor');
  const selectedModel = tutorModels.state?.selection?.modelId ?? GEMINI_MODELS[0].id;
  const [selectedPersona, setSelectedPersona] = useState<PersonaType>('tutor');
  const [selectedPower, setSelectedPower] = useState<PowerMode>('max');
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [hasApiKey, setHasApiKey] = useState<boolean>(false);
  const [menuOpen, setMenuOpen] = useState(false);
  // Mobile: secondary tool controls (model / persona / power / API key) are
  // tucked behind a dedicated toggle, so the focused composer is just the
  // field and Send. Desktop renders them inline and never touches this.
  const [toolsOpen, setToolsOpen] = useState(false);
  const menuRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  // Mobile Back for this full-screen surface: history pop when there is
  // history (e.g. Community/Assistant → here), Dashboard otherwise.
  const goBack = useSmartBack('/community');

  // Soft-keyboard overlap (iOS): lifts the composer above the keyboard.
  const keyboardOverlap = useKeyboardOverlap();

  // Restore the persisted presentation mode (UI-only preference).
  useEffect(() => {
    setSelectedPower(getStoredPowerMode());
  }, []);

  const handlePowerChange = (mode: PowerMode) => {
    setSelectedPower(mode);
    setStoredPowerMode(mode);
  };

  const currentPower = POWER_PRESETS.find((p) => p.id === selectedPower) || POWER_PRESETS[POWER_PRESETS.length - 1];

  const [messages, setMessages] = useState<Message[]>([makeWelcomeMessage()]);

  // ── Work Mode — private Beta, admin-only ─────────────────────────────────
  // For students/teachers Work Mode effectively does not exist: no entry
  // points are rendered and any direct ?mode=work / stored preference is
  // coerced back to chat (server APIs additionally enforce 403).
  const canUseWorkMode = canAccessWorkBeta(user?.roles ?? []);
  const [workMode, setWorkMode] = useState(false);
  useEffect(() => {
    try {
      const wantsWork =
        searchParams.get('mode') === 'work' || window.localStorage.getItem('r1-assistant-mode') === 'work';
      if (wantsWork && canUseWorkMode) {
        setWorkMode(true);
      } else if (wantsWork && !canUseWorkMode) {
        setWorkMode(false);
        try {
          window.localStorage.setItem('r1-assistant-mode', 'chat');
        } catch {
          // Preference only.
        }
      }
    } catch {
      if (searchParams.get('mode') === 'work' && canUseWorkMode) setWorkMode(true);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canUseWorkMode]);
  // Fail-closed: a role change (or slow role load) never leaves a non-admin
  // inside Work Mode.
  useEffect(() => {
    if (!canUseWorkMode && workMode) setWorkMode(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canUseWorkMode]);
  const setMode = (work: boolean) => {
    // Silently ignore Work requests from non-beta roles.
    if (work && !canUseWorkMode) {
      setWorkMode(false);
      try {
        window.localStorage.setItem('r1-assistant-mode', 'chat');
      } catch {
        // Preference only.
      }
      const params = new URLSearchParams(searchParams.toString());
      params.delete('mode');
      const qs = params.toString();
      router.push(`/ai-tutor${qs ? `?${qs}` : ''}`, { scroll: false });
      return;
    }
    setWorkMode(work);
    try {
      window.localStorage.setItem('r1-assistant-mode', work ? 'work' : 'chat');
    } catch {
      // Preference only.
    }
    const params = new URLSearchParams(searchParams.toString());
    if (work) params.set('mode', 'work');
    else params.delete('mode');
    const qs = params.toString();
    router.push(`/ai-tutor${qs ? `?${qs}` : ''}`, { scroll: false });
  };

  const [inputValue, setInputValue] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const [stickToBottom, setStickToBottom] = useState(true);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // ── Attachments (≤ 4 images, ≤ 3 documents, each under 20 MB) ─────────────
  const [attachments, setAttachments] = useState<TutorAttachment[]>([]);
  const [attachmentError, setAttachmentError] = useState('');

  const newAttachmentId = () => `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;

  /** Stage one image: validated, then read as a data URL. */
  const stageImageAttachment = async (file: File): Promise<TutorAttachment> => {
    const err = validateChatImage(file);
    if (err) throw new Error(err);
    const dataUrl = await fileToDataUrl(file, resolveFileMimeType(file));
    return { id: newAttachmentId(), name: file.name, size: file.size, kind: 'image', dataUrl };
  };

  /**
   * Stage one document: a PDF travels as bytes (the model reads it natively),
   * a Word or text file is read locally and travels as its text.
   */
  const stageDocumentAttachment = async (file: File): Promise<TutorAttachment> => {
    const err = validateChatDocument(file);
    if (err) throw new Error(err);
    const id = newAttachmentId();
    if (detectChatDocumentType(file) === 'pdf') {
      const dataUrl = await fileToDataUrl(file, 'application/pdf');
      return { id, name: file.name, size: file.size, kind: 'pdf', dataUrl };
    }
    const text = await extractChatDocumentText(file);
    if (!text.trim()) throw new Error(`"${file.name}" contains no readable text.`);
    return { id, name: file.name, size: file.size, kind: 'text', text };
  };

  /**
   * Stage the picked files. A rejected file never blocks the others — the
   * reason is shown in the composer and the rest of the batch is kept.
   */
  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setAttachmentError('');
    // Counted locally: the loop awaits between files, so the state may be
    // stale by the time the next file is staged.
    let imageCount = attachments.filter((a) => a.kind === 'image').length;
    let documentCount = attachments.filter((a) => a.kind !== 'image').length;

    for (const file of Array.from(files)) {
      const isImage = resolveFileMimeType(file).startsWith('image/');
      try {
        if (isImage && imageCount >= MAX_IMAGES_PER_MESSAGE) {
          throw new Error(`Maximum ${MAX_IMAGES_PER_MESSAGE} images per message.`);
        }
        if (!isImage && documentCount >= MAX_DOCUMENTS_PER_MESSAGE) {
          throw new Error(`Maximum ${MAX_DOCUMENTS_PER_MESSAGE} documents per message.`);
        }
        const attachment = isImage
          ? await stageImageAttachment(file)
          : await stageDocumentAttachment(file);
        if (isImage) imageCount += 1;
        else documentCount += 1;
        setAttachments((prev) => [...prev, attachment]);
      } catch (err) {
        setAttachmentError(
          err instanceof Error ? err.message : `"${file.name}" could not be read.`
        );
      }
    }
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const removeAttachment = (id: string) => {
    setAttachments((prev) => prev.filter((a) => a.id !== id));
  };

  // Check connection on mount and when settings close (server-side truth —
  // the key itself never reaches the client).
  const checkKey = async () => {
    try {
      const res = await fetch('/api/ai/connect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ check: true }),
      });
      const data = await res.json().catch(() => ({}));
      setHasApiKey(res.ok && data.connected === true);
    } catch {
      setHasApiKey(false);
    }
  };

  useEffect(() => {
    checkKey();
  }, [isSettingsOpen]);

  // ── Persistent conversations ────────────────────────────────────────────
  const [activeConversationId, setActiveConversationId] = useState<string | null>(null);
  const [conversationList, setConversationList] = useState<TutorConversation[]>([]);
  const [conversationsLoading, setConversationsLoading] = useState(false);
  const [conversationsError, setConversationsError] = useState<string | null>(null);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const loadTokenRef = useRef(0);
  const listRefreshTriedRef = useRef<Set<string>>(new Set());
  const conversationParam = searchParams.get('conversation');

  const activeConversation = conversationList.find((c) => c.id === activeConversationId) || null;

  const refreshConversationList = useCallback(async () => {
    if (!user) return;
    setConversationsLoading(true);
    try {
      setConversationList(await listAiConversations());
      setConversationsError(null);
    } catch {
      setConversationsError('Check your connection and try again.');
    } finally {
      setConversationsLoading(false);
    }
  }, [user]);

  useEffect(() => {
    refreshConversationList();
  }, [refreshConversationList]);

  // A deep-linked conversation may exist but not be in the loaded page of the
  // list — refresh once so it appears (guarded against repeat attempts).
  useEffect(() => {
    if (!activeConversationId || conversationsLoading) return;
    if (conversationList.some((c) => c.id === activeConversationId)) return;
    if (listRefreshTriedRef.current.has(activeConversationId)) return;
    listRefreshTriedRef.current.add(activeConversationId);
    refreshConversationList();
  }, [activeConversationId, conversationList, conversationsLoading, refreshConversationList]);

  const loadConversation = useCallback(async (id: string) => {
    const token = ++loadTokenRef.current;
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const [conv, rows] = await Promise.all([getAiConversation(id), getAiMessages(id)]);
      if (token !== loadTokenRef.current) return;
      if (!conv) {
        setHistoryError('This conversation could not be found or you no longer have access to it.');
        setMessages([]);
        setActiveConversationId(null);
        return;
      }
      const restored: Message[] = rows.map((r) => ({
        id: r.id,
        role: r.role === 'assistant' ? 'assistant' : 'user',
        content: r.content,
        timestamp: new Date(r.created_at).toLocaleTimeString([], {
          hour: '2-digit',
          minute: '2-digit',
        }),
        model: typeof r.metadata?.model === 'string' ? r.metadata.model : undefined,
        tokensUsed: r.tokens_used || undefined,
        images: Array.isArray(r.metadata?.images) ? (r.metadata.images as string[]) : undefined,
        documents: Array.isArray(r.metadata?.documents)
          ? (r.metadata.documents as TutorDocumentMeta[])
          : undefined,
      }));
      setMessages(restored);
      setActiveConversationId(conv.id);
      // Restore the presentation settings saved with the conversation.
      // (Model: account-level per-feature selection, not per conversation.)
      if (conv.persona && SYSTEM_PERSONAS[conv.persona as PersonaType]) {
        setSelectedPersona(conv.persona as PersonaType);
      }
      if (conv.power_mode && POWER_PRESETS.some((p) => p.id === conv.power_mode)) {
        setSelectedPower(conv.power_mode as PowerMode);
      }
      setStickToBottom(true);
    } catch (err) {
      if (token !== loadTokenRef.current) return;
      setHistoryError('Failed to load this conversation. Please try again.');
      setMessages([]);
      setActiveConversationId(null);
    } finally {
      if (token === loadTokenRef.current) setHistoryLoading(false);
    }
  }, []);

  // Open the conversation referenced in the URL (?conversation=<id>).
  // Guard against re-opening the currently active conversation (e.g. after the
  // URL is updated when a new chat is created).
  useEffect(() => {
    if (!user) return;
    if (!conversationParam) return;
    if (conversationParam === activeConversationId) return;
    loadConversation(conversationParam);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conversationParam, user]);

  // Stream-following: pin to the bottom instantly. Smooth scrolling would
  // restart its animation on every incoming token, which never finishes while
  // content keeps growing and makes the stream look choppy.
  const scrollToBottom = () => {
    const el = scrollContainerRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  };

  // One-off animated scroll (e.g. "jump to latest" button).
  const smoothScrollToBottom = () => {
    const el = scrollContainerRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: 'smooth' });
  };

  // Only follow the stream while the user is at (or near) the bottom. If they
  // scroll up to read an earlier part of the answer, stop auto-scrolling so
  // the model keeps typing without yanking the view — and show a "jump to
  // bottom" button instead.
  const handleMessagesScroll = () => {
    const el = scrollContainerRef.current;
    if (!el) return;
    setStickToBottom(el.scrollHeight - el.scrollTop - el.clientHeight < 120);
  };

  useEffect(() => {
    if (!stickToBottom) return;
    scrollToBottom();
  }, [messages, isLoading, stickToBottom]);

  // Close the "..." menu when clicking/tapping anywhere else.
  useEffect(() => {
    if (!menuOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [menuOpen]);

  // Auto-grow the composer textarea (up to ~8 lines).
  const handleInputChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setInputValue(e.target.value);
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  };

  const handleSend = async () => {
    if ((!inputValue.trim() && attachments.length === 0) || isLoading || historyLoading || !user) return;

    setStickToBottom(true);
    setApiError(null);
    const userText = inputValue.trim();
    const imageDataUrls = attachments
      .filter((a) => a.kind === 'image')
      .map((a) => a.dataUrl as string);
    const documentMeta: TutorDocumentMeta[] = attachments
      .filter((a) => a.kind !== 'image')
      .map((a) => ({
        name: a.name,
        kind: a.kind === 'pdf' ? 'pdf' : 'text',
        size: a.size,
        ...(a.kind === 'text' ? { text: a.text } : {}),
      }));
    // The payload: images and PDFs as bytes, documents as extracted text.
    const fileInputs: ChatFileInput[] = attachments.map((a) =>
      a.kind === 'text'
        ? { kind: 'text', name: a.name, text: a.text }
        : { kind: a.kind, name: a.name, dataUrl: a.dataUrl }
    );
    const userMsg: Message = {
      id: `msg_user_${Date.now()}`,
      role: 'user',
      content: userText,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      images: imageDataUrls.length ? imageDataUrls : undefined,
      documents: documentMeta.length ? documentMeta : undefined,
    };

    const streamingMsgId = `msg_ai_${Date.now()}`;
    const placeholderMsg: Message = {
      id: streamingMsgId,
      role: 'assistant',
      content: '',
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      model: selectedModel,
    };

    const newHistory = [...messages, userMsg];
    setMessages([...newHistory, placeholderMsg]);
    setInputValue('');
    if (textareaRef.current) textareaRef.current.style.height = 'auto';
    setAttachments([]);
    setAttachmentError('');
    setIsLoading(true);

    // First message of a fresh chat: create the conversation so everything
    // below is persisted into history (title derives from the first message).
    let convId = activeConversationId;
    if (!convId) {
      try {
        const conv = await createAiConversation({
          userId: user.id,
          title: deriveConversationTitle(userText || documentMeta[0]?.name || ''),
          modelName: selectedModel,
          persona: selectedPersona,
          powerMode: selectedPower,
        });
        convId = conv.id;
        setActiveConversationId(conv.id);
        setConversationList((prev) => [conv, ...prev.filter((c) => c.id !== conv.id)]);
        const params = new URLSearchParams(searchParams.toString());
        params.set('conversation', conv.id);
        router.push(`/ai-tutor?${params.toString()}`, { scroll: false });
      } catch {
        setMessages((prev) => prev.filter((m) => m.id !== streamingMsgId));
        setApiError('Could not start a new conversation. Please try again.');
        setIsLoading(false);
        return;
      }
    }
    const targetConversationId: string = convId;
    const currentSettings = {
      modelName: selectedModel,
      persona: selectedPersona,
      powerMode: selectedPower,
    };

    // Persist the user message in parallel with streaming so model latency
    // starts immediately instead of waiting on Postgres round-trips.
    const userSavePromise = saveAiMessage(
      targetConversationId,
      {
        role: 'user',
        content: userText,
        metadata: {
          ...(imageDataUrls.length ? { images: imageDataUrls } : {}),
          ...(documentMeta.length ? { documents: documentMeta } : {}),
        },
      },
      currentSettings
    ).catch(() => {
      setApiError('Your message could not be saved to conversation history.');
    });

    // Multimodal payload: the latest user message carries the attachments.
    const apiMessages: { role: 'user' | 'assistant'; content: string | ChatContentPart[] }[] =
      newHistory.map((m) => ({ role: m.role, content: m.content }));
    if (fileInputs.length > 0) {
      const last = apiMessages[apiMessages.length - 1];
      last.content = buildChatContentParts(String(last.content), fileInputs);
    }

    const trimmedPayloadMessages = trimChatHistoryForInference([
      ...(lessonContext
        ? [{
            role: 'system' as const,
            content: `The student is currently studying the lesson "${lessonContext}"${lessonPart ? ` (Part: "${lessonPart}")` : ''}. Answer specifically in the context of this lesson and part.`,
          }]
        : []),
      ...apiMessages,
    ]);

    const apiKey = undefined; // resolved server-side: env key, then the user's stored key

    let streamedText = '';
    const coalescer = createChunkCoalescer((delta) => {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === streamingMsgId ? { ...m, content: m.content + delta } : m
        )
      );
    });
    const flushPending = coalescer.flush;

    await sendGeminiStreamingMessage(
      {
        apiKey,
        // Explicit only once loaded; otherwise the server resolves the
        // account's saved "tutor" preference itself.
        model: tutorModels.state?.selection?.modelId,
        persona: selectedPersona,
        messages: trimmedPayloadMessages,
      },
      // onChunk — append each token to the streaming message
      (text: string) => {
        streamedText += text;
        coalescer.push(text);
      },
      // onDone — finalize the message, then persist it
      (model: string, meta?: StreamDoneMeta) => {
        flushPending();
        setMessages((prev) =>
          prev.map((m) =>
            m.id === streamingMsgId
              ? {
                  ...m,
                  model,
                  truncated: meta?.truncated === true,
                  truncationReason: meta?.truncationReason,
                }
              : m
          )
        );
        const finalContent = streamedText.trim() || '(no response)';
        userSavePromise
          .then(() =>
            saveAiMessage(
              targetConversationId,
              { role: 'assistant', content: finalContent, metadata: { model } },
              currentSettings
            )
          )
          .then(refreshConversationList)
          .catch(() => {});
        setIsLoading(false);
      },
      // onError — flush buffered chunks, show error message and persist it too
      (error: string) => {
        flushPending();
        setApiError(error);
        const errorContent = `❌ Gemini API Request Failed:\n${error}`;
        const hasPartial = streamedText.trim().length > 0;
        const persistedContent = hasPartial ? streamedText.trim() : errorContent;
        setMessages((prev) =>
          prev.map((m) => {
            if (m.id !== streamingMsgId) return m;
            if (hasPartial) {
              return {
                ...m,
                truncated: true,
                truncationReason: 'stream_interrupted',
              };
            }
            return { ...m, content: errorContent };
          })
        );
        userSavePromise
          .then(() =>
            saveAiMessage(
              targetConversationId,
              { role: 'assistant', content: persistedContent, metadata: { model: selectedModel } },
              currentSettings
            )
          )
          .then(refreshConversationList)
          .catch(() => {});
        setIsLoading(false);
      }
    );
  };

  const handleContinue = async (targetMsgId: string) => {
    if (isLoading) return;
    const targetIdx = messages.findIndex((m) => m.id === targetMsgId);
    if (targetIdx < 0) return;

    const historySlice = messages
      .slice(0, targetIdx + 1)
      .map((m) => ({ role: m.role, content: m.content }));
    const trimmedPayloadMessages = trimChatHistoryForInference([
      ...(lessonContext
        ? [{
            role: 'system' as const,
            content: `The student is currently studying the lesson "${lessonContext}"${lessonPart ? ` (Part: "${lessonPart}")` : ''}. Answer specifically in the context of this lesson and part.`,
          }]
        : []),
      ...historySlice,
      { role: 'user' as const, content: CONTINUE_GENERATING_PROMPT },
    ]);

    setApiError(null);
    setIsLoading(true);
    setMessages((prev) =>
      prev.map((m) =>
        m.id === targetMsgId
          ? { ...m, truncated: false, truncationReason: undefined }
          : m
      )
    );

    let continuedText = '';
    const coalescer = createChunkCoalescer((delta) => {
      setMessages((prev) =>
        prev.map((m) =>
          m.id === targetMsgId ? { ...m, content: m.content + delta } : m
        )
      );
    });

    await sendGeminiStreamingMessage(
      {
        model: tutorModels.state?.selection?.modelId,
        persona: selectedPersona,
        messages: trimmedPayloadMessages,
      },
      (text: string) => {
        continuedText += text;
        coalescer.push(text);
      },
      (model: string, meta?: StreamDoneMeta) => {
        coalescer.flush();
        setMessages((prev) =>
          prev.map((m) =>
            m.id === targetMsgId
              ? {
                  ...m,
                  model,
                  truncated: meta?.truncated === true,
                  truncationReason: meta?.truncationReason,
                }
              : m
          )
        );
        if (activeConversationId && continuedText.trim()) {
          saveAiMessage(
            activeConversationId,
            { role: 'assistant', content: continuedText.trim(), metadata: { model } },
            {
              modelName: selectedModel,
              persona: selectedPersona,
              powerMode: selectedPower,
            }
          )
            .then(refreshConversationList)
            .catch(() => {});
        }
        setIsLoading(false);
      },
      (error: string) => {
        coalescer.flush();
        setApiError(error);
        setMessages((prev) =>
          prev.map((m) =>
            m.id === targetMsgId
              ? { ...m, truncated: true, truncationReason: 'stream_interrupted' }
              : m
          )
        );
        setIsLoading(false);
      }
    );
  };

  const handleCopy = (id: string, text: string) => {
    navigator.clipboard.writeText(text);
    setCopiedId(id);
    setTimeout(() => setCopiedId(null), 2000);
  };

  const handleExportTranscript = () => {
    const transcript = messages
      .map((m) => `### ${m.role === 'user' ? 'Student' : 'Study Assistant'} (${m.timestamp})\n${m.content}\n`)
      .join('\n---\n\n');

    const blob = new Blob([transcript], { type: 'text/markdown' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `r1-ai-tutor-transcript-${Date.now()}.md`;
    a.click();
  };

  const deriveConversationTitle = (text: string): string => {
    const clean = text.replace(/\s+/g, ' ').trim();
    if (!clean) return 'New chat';
    const truncated = clean.length > 60 ? `${clean.slice(0, 57).trimEnd()}...` : clean;
    return truncated.charAt(0).toUpperCase() + truncated.slice(1);
  };

  const handleNewChat = () => {
    loadTokenRef.current += 1;
    setActiveConversationId(null);
    setHistoryError(null);
    setHistoryOpen(false);
    setStickToBottom(true);
    setMessages([makeWelcomeMessage()]);
    const params = new URLSearchParams(searchParams.toString());
    params.delete('conversation');
    const qs = params.toString();
    router.push(`/ai-tutor${qs ? `?${qs}` : ''}`, { scroll: false });
  };

  const handleRename = (id: string, title: string) => {
    setConversationList((prev) => prev.map((c) => (c.id === id ? { ...c, title } : c)));
    renameAiConversation(id, title).catch(() => refreshConversationList());
  };

  const handleDelete = (id: string) => {
    setConversationList((prev) => prev.filter((c) => c.id !== id));
    deleteAiConversation(id).catch(() => refreshConversationList());
    if (activeConversationId === id) handleNewChat();
  };

  const handleOpenConversation = (id: string) => {
    if (id === activeConversationId) {
      setHistoryOpen(false);
      return;
    }
    const params = new URLSearchParams(searchParams.toString());
    params.set('conversation', id);
    router.push(`/ai-tutor?${params.toString()}`, { scroll: false });
  };

  const getPersonaIcon = (p: PersonaType) => {
    switch (p) {
      case 'math_physics': return <Calculator className="h-3.5 w-3.5" />;
      case 'coding': return <Code2 className="h-3.5 w-3.5" />;
      case 'socratic': return <HelpCircle className="h-3.5 w-3.5" />;
      case 'translator': return <Globe2 className="h-3.5 w-3.5" />;
      default: return <BookOpenCheck className="h-3.5 w-3.5" />;
    }
  };

  const currentModelName = GEMINI_MODELS.find((m) => m.id === selectedModel)?.name
    ?? (tutorModels.state?.selection?.providerLabel &&
        !selectedModel.toLowerCase().includes(tutorModels.state.selection.providerLabel.toLowerCase())
      ? `${tutorModels.state.selection.providerLabel} · ${selectedModel}`
      : selectedModel);

  // Attachment counters for the composer hint.
  const stagedImageCount = attachments.filter((a) => a.kind === 'image').length;
  const stagedDocumentCount = attachments.filter((a) => a.kind !== 'image').length;

  // Work Mode replaces the chat column (same Assistant page, same shell).
  // Private Beta: only admins ever reach the workspace, even via ?mode=work.
  if (workMode && canUseWorkMode) {
    return (
      <div
        className="flex h-full bg-[var(--color-background-body)] workspace-mobile-bottom"
        style={keyboardOverlap > 0 ? { paddingBottom: `${keyboardOverlap}px` } : undefined}
      >
        <div className="flex min-w-0 flex-1 flex-col">
          <WorkMode onExit={() => setMode(false)} />
        </div>
      </div>
    );
  }

  return (
    <div
  className="flex h-full bg-[var(--color-background-body)] workspace-mobile-bottom"
  style={keyboardOverlap > 0 ? { paddingBottom: `${keyboardOverlap}px` } : undefined}
>
      {/* ══════════ CONVERSATION PANEL — history (desktop panel + mobile drawer) ══════════ */}
        <TutorConversationPanel
        conversations={conversationList}
        activeId={activeConversationId}
        loading={conversationsLoading}
        error={conversationsError}
        onRetry={refreshConversationList}
        onNewChat={handleNewChat}
        onSelect={handleOpenConversation}
        onRename={handleRename}
        onDelete={handleDelete}
        open={historyOpen}
        onOpenChange={setHistoryOpen}
        headerSlot={
          // Cross-navigation to the Lessons Generator — the AI Assist Chat's
          // desktop entry point back into the lesson pipeline. Desktop header
          // only; the mobile drawer layout is untouched.
          <Link
            href="/lessons"
            className="flex h-8 w-full items-center gap-2 rounded-[var(--radius-element,6px)] border border-[var(--color-border)] bg-[var(--color-background-surface)] px-2.5 text-[12px] font-medium text-[var(--color-text-secondary)] transition-colors hover:border-[var(--color-border-emphasized)] hover:text-[var(--color-text-primary)]"
          >
            <BookOpen className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            {t('aiTutor.openLessons')}
          </Link>
        }
      />

      <div className="flex min-w-0 flex-1 flex-col">
        {/* Mobile top bar — Back to the parent surface + history access
            (desktop uses the side panel and browser chrome). */}
        <div className="flex h-12 shrink-0 items-center gap-2.5 border-b border-[var(--color-border)] px-3 md:hidden">
          <button
            type="button"
            onClick={goBack}
            aria-label="Back"
            title="Back"
            className="-ms-1 flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-element,8px)] text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-background-hover)] hover:text-[var(--color-text-primary)]"
          >
            <ArrowLeft className="h-4 w-4" />
          </button>
          <button
            type="button"
            onClick={() => setHistoryOpen(true)}
            aria-label="Open conversation list"
            title="Conversations"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-element,8px)] text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-background-hover)] hover:text-[var(--color-text-primary)]"
          >
            <Menu className="h-4 w-4" />
          </button>
          <span className="min-w-0 truncate text-[14px] font-semibold text-[var(--color-text-primary)]">
            {activeConversation ? activeConversation.title : 'Study Assistant'}
          </span>
          <div className="flex-1" />
          {canUseWorkMode && (
            <Button
              size="sm"
              onClick={() => setMode(true)}
              className="h-8 shrink-0 gap-1.5 text-xs"
              title="Work Mode · Beta — build web projects with the agent"
            >
              <Hammer className="h-3.5 w-3.5" aria-hidden="true" /> Work
              <span className="text-[9px] font-semibold uppercase tracking-wider opacity-60">
                Beta
              </span>
            </Button>
          )}
        </div>

        {/* Desktop top mode bar — houses Work Mode switch outside the composer */}
        {canUseWorkMode && (
          <div className="hidden h-11 shrink-0 items-center justify-between border-b border-[var(--color-border)] px-4 md:flex">
            <span className="min-w-0 truncate text-[13px] font-medium text-[var(--color-text-secondary)]">
              {activeConversation ? activeConversation.title : 'Study Assistant'}
            </span>
            <div
              role="group"
              aria-label="Workspace mode"
              className="inline-flex items-center rounded-[var(--radius-element,6px)] border border-[var(--color-border)] bg-[var(--color-background-surface)] p-0.5"
            >
              <button
                type="button"
                onClick={() => setMode(false)}
                aria-pressed={true}
                className="inline-flex h-7 items-center gap-1.5 rounded-[5px] bg-[var(--color-background-card)] px-2.5 text-xs font-medium text-[var(--color-text-primary)] shadow-[var(--shadow-low)]"
              >
                <BookOpenCheck className="h-3.5 w-3.5" aria-hidden="true" />
                Tutor
              </button>
              <button
                type="button"
                onClick={() => setMode(true)}
                aria-pressed={false}
                title="Work Mode · Beta — build web projects with the agent"
                className="inline-flex h-7 items-center gap-1.5 rounded-[5px] px-2.5 text-xs font-medium text-[var(--color-text-secondary)] transition-colors hover:text-[var(--color-text-primary)]"
              >
                <Hammer className="h-3.5 w-3.5" aria-hidden="true" />
                Work
                <span className="text-[9px] font-semibold uppercase tracking-wider opacity-60">
                  Beta
                </span>
              </button>
            </div>
          </div>
        )}

      {/* ══════════ CONVERSATION — edge-to-edge workspace ══════════ */}
      <div
        ref={scrollContainerRef}
        onScroll={handleMessagesScroll}
        className="relative flex-1 min-h-0 overflow-y-auto overscroll-contain"
      >
        {!stickToBottom && (
          <button
            type="button"
            onClick={() => {
              setStickToBottom(true);
              smoothScrollToBottom();
            }}
            className="absolute bottom-4 right-4 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-[var(--color-border)] bg-[var(--color-background-card)] shadow-[var(--shadow-low)] transition-all hover:bg-[var(--color-background-hover)]"
            title="Jump to latest message"
          >
            <ChevronDown className="h-4 w-4 text-[var(--color-text-secondary)]" />
          </button>
        )}

        <div className="mx-auto w-full max-w-3xl px-4 sm:px-6 py-6 md:py-10">
          {lessonContext && (
            <div className="mb-6 flex items-center gap-2 rounded-[var(--radius-element,8px)] border border-[var(--color-border)] bg-[var(--color-background-card)] px-3 py-2 text-[11px] font-medium text-[var(--color-text-secondary)]">
              <BookOpen className="h-3.5 w-3.5 shrink-0 text-[var(--color-text-disabled)]" aria-hidden="true" />
              <span className="min-w-0 truncate">Answering with lesson in context: {lessonContext}</span>
              {lessonPart && <span className="hidden shrink-0 tabular-nums text-[var(--color-text-disabled)] sm:inline">• {lessonPart}</span>}
            </div>
          )}


      {historyLoading ? (
        <R1Loading label="Loading conversation" rows={3} />
      ) : historyError ? (
        <div className="py-10">
          <R1Error message={historyError} />
          <Button size="sm" onClick={handleNewChat} className="mt-3 text-xs font-semibold">
            Start a new chat
          </Button>
        </div>
      ) : (
      <div className="space-y-7">
        {messages.map((msg, idx) => (
          <div key={msg.id} className={cn('flex gap-3', msg.role === 'user' ? 'justify-end' : 'justify-start')}>
            {msg.role === 'assistant' && (
              <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-element,6px)] border border-[var(--color-border)] bg-[var(--color-background-surface)]">
                <Bot className="h-3.5 w-3.5 text-[var(--color-text-secondary)]" aria-hidden="true" />
              </div>
            )}

            <div className={cn('group min-w-0', msg.role === 'assistant' ? 'flex-1' : 'max-w-[85%] sm:max-w-[75%]')}>
              {/* Assistant header: model + persona */}
              {msg.role === 'assistant' && (
                <div className="flex items-center gap-2 pb-1.5 text-[11px] font-medium text-[var(--color-text-disabled)]">
                  <span className="flex items-center gap-1.5 text-[var(--color-text-secondary)]">
                    <BookOpenCheck className="h-3 w-3 text-[var(--color-text-secondary)]" />
                    {GEMINI_MODELS.find((m) => m.id === msg.model)?.name || msg.model || 'Gemini'}
                  </span>
                  <span className="hidden sm:flex items-center gap-1">
                    {getPersonaIcon(selectedPersona)} {SYSTEM_PERSONAS[selectedPersona].name}
                  </span>
                  {msg.tokensUsed ? (
                    <span className="flex items-center gap-1 tabular-nums text-[var(--color-text-disabled)]">
                      <Zap className="h-3 w-3" aria-hidden="true" /> {msg.tokensUsed} tokens
                    </span>
                  ) : null}
                </div>
              )}

              {/* Message content — flat typography for assistant, hairline chip for user */}
              <div
                dir={detectContentDir(msg.content)}
                className={cn(
                  msg.role === 'assistant'
                    ? 'text-[15px] leading-7 text-[var(--color-text-primary)]'
                    : 'inline-block break-words rounded-[var(--radius-element,8px)] border border-[var(--color-border)] bg-[var(--color-background-surface)] px-4 py-2.5 text-[15px] leading-7 text-[var(--color-text-primary)]'
                )}
              >
                {msg.role === 'assistant' ? (
                  msg.content ? (
                    <MarkdownRenderer content={msg.content} />
                  ) : isLoading ? (
                    <div className="inline-flex items-center gap-1.5 rounded-full border border-[var(--color-border)] bg-[var(--color-background-card)] px-4 py-2.5">
                      <div className="h-1.5 w-1.5 rounded-full bg-[var(--color-text-secondary)] animate-bounce" />
                      <div className="h-1.5 w-1.5 rounded-full bg-[var(--color-text-secondary)] animate-bounce [animation-delay:0.15s]" />
                      <div className="h-1.5 w-1.5 rounded-full bg-[var(--color-text-secondary)] animate-bounce [animation-delay:0.3s]" />
                    </div>
                  ) : null
                ) : (
                  <div dir={detectContentDir(msg.content)} className="break-words whitespace-pre-wrap font-normal">
                    {msg.content}
                    {msg.images && msg.images.length > 0 && (
                      <div className="mt-2.5 grid grid-cols-2 gap-2">
                        {msg.images.map((src, i) => (
                          <img
                            key={i}
                            src={src}
                            alt={`Attachment ${i + 1}`}
                            className="h-40 w-full rounded-[var(--radius-element,6px)] border border-[var(--color-border)] object-cover"
                          />
                        ))}
                      </div>
                    )}
                    {msg.documents && msg.documents.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {msg.documents.map((doc, i) => (
                          <span
                            key={`${doc.name}-${i}`}
                            className="inline-flex max-w-full items-center gap-1.5 rounded-[var(--radius-element,6px)] border border-[var(--color-border)] bg-[var(--color-background-card)] px-2 py-1 text-[11px] font-medium text-[var(--color-text-secondary)]"
                            title={doc.kind === 'pdf' ? 'PDF attachment' : 'Document attachment'}
                          >
                            <FileText className="h-3.5 w-3.5 shrink-0 text-[var(--color-text-disabled)]" aria-hidden="true" />
                            <span className="truncate">{doc.name}</span>
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {msg.role === 'assistant' && msg.truncated && !isLoading && idx === messages.length - 1 && (
                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-element,8px)] border border-[var(--color-border-warning)] bg-[var(--color-warning-muted)] px-3 py-2 text-xs text-[var(--color-on-warning-muted)]">
                  <span>
                    {msg.truncationReason === 'max_tokens'
                      ? 'Response reached the length limit.'
                      : 'Response stream was interrupted.'}
                  </span>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => void handleContinue(msg.id)}
                    className="h-7 px-2.5 text-xs"
                  >
                    Continue generating
                  </Button>
                </div>
              )}

              {/* Footer: timestamp + copy */}
              <div className={cn('mt-1 flex items-center gap-2 text-[10px] text-[var(--color-text-disabled)]', msg.role === 'user' && 'justify-end')}>
                <span>{msg.timestamp}</span>
                <button
                  onClick={() => handleCopy(msg.id, msg.content)}
                  className="flex items-center gap-1 transition-opacity hover:text-[var(--color-text-primary)] focus:opacity-100 md:opacity-0 md:group-hover:opacity-100"
                >
                  {copiedId === msg.id ? (
                    <><Check className="h-3 w-3 text-[var(--color-success)]" /> Copied</>
                  ) : (
                    <><Copy className="h-3 w-3" /> Copy</>
                  )}
                </button>
              </div>
            </div>

            {msg.role === 'user' && (
              <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-element,6px)] bg-[var(--color-accent)] text-[10px] font-bold text-[var(--color-on-accent)]">
                {user?.displayName ? user.displayName.slice(0, 2).toUpperCase() : 'US'}
              </div>
            )}
          </div>
        ))}

        {isLoading && messages[messages.length - 1]?.role !== 'assistant' && (
          <div className="flex items-center gap-3">
            <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-element,6px)] border border-[var(--color-border)] bg-[var(--color-background-surface)]">
              <Bot className="h-3.5 w-3.5 text-[var(--color-text-secondary)]" aria-hidden="true" />
            </div>
            <div className="flex items-center gap-1.5 rounded-full border border-[var(--color-border)] bg-[var(--color-background-card)] px-4 py-2.5">
              <div className="h-1.5 w-1.5 rounded-full bg-[var(--color-text-secondary)] animate-bounce" />
              <div className="h-1.5 w-1.5 rounded-full bg-[var(--color-text-secondary)] animate-bounce [animation-delay:0.15s]" />
              <div className="h-1.5 w-1.5 rounded-full bg-[var(--color-text-secondary)] animate-bounce [animation-delay:0.3s]" />
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>
      )}
        </div>
      </div>

      {/* ══════════ COMPOSER — anchored at the bottom ══════════ */}
      <div className="shrink-0">
        <div className="mx-auto w-full max-w-3xl px-3 pb-4 pt-2.5 sm:px-6 md:pb-6 md:pt-4">
          {/* Missing API key notice */}
          {!hasApiKey && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-x-3 gap-y-2 rounded-[var(--radius-element,8px)] border border-[var(--color-border)] bg-[var(--color-background-card)] px-3 py-2.5 text-xs text-[var(--color-text-secondary)]">
              <div className="flex min-w-0 items-center gap-2.5">
                <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-element,6px)] bg-[var(--color-accent)] text-[var(--color-on-accent)]">
                  <Key className="h-3.5 w-3.5" aria-hidden="true" />
                </div>
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-[var(--color-text-primary)]">Set up your Gemini API key</p>
                  <p className="text-[11px] text-[var(--color-text-secondary)]">Enter your <code className="rounded-[var(--radius-element,6px)] border border-[var(--color-border)] bg-[var(--color-background-surface)] px-1 py-0.5 tabular-nums" dir="ltr">Gemini API key</code> to start receiving responses.</p>
                </div>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                <a
                  href="https://aistudio.google.com/app/apikey"
                  target="_blank"
                  rel="noopener noreferrer"
                  className="hidden items-center gap-1 rounded-[var(--radius-element,6px)] px-2.5 py-1.5 text-xs font-semibold text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-background-hover)] hover:text-[var(--color-text-primary)] sm:flex"
                >
                  Get free key <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
                <Button size="sm" onClick={() => setIsSettingsOpen(true)} className="text-xs font-semibold">
                  Enter key
                </Button>
              </div>
            </div>
          )}

          <div className="rounded-[var(--radius-container,12px)] border border-[var(--color-border-control)] bg-[var(--color-background-card)] transition-colors focus-within:border-transparent focus-within:ring-2 focus-within:ring-[var(--color-accent)]">
            {/* Attachment previews */}
            {attachments.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 px-3 pt-3">
                {attachments.map((a) => (
                  <div key={a.id} className="relative group/att">
                    {a.kind === 'image' ? (
                      <img
                        src={a.dataUrl}
                        alt={a.name}
                        className="h-14 w-14 rounded-[var(--radius-element,8px)] border border-[var(--color-border)] object-cover"
                      />
                    ) : (
                      <div
                        className="flex h-14 w-40 max-w-[45vw] items-center gap-2 rounded-[var(--radius-element,8px)] border border-[var(--color-border)] bg-[var(--color-background-surface)] px-2.5"
                        title={a.kind === 'pdf' ? `${a.name} — read natively by the model` : `${a.name} — text extracted`}
                      >
                        <FileText className="h-4 w-4 shrink-0 text-[var(--color-text-disabled)]" aria-hidden="true" />
                        <span className="min-w-0 flex-1 truncate text-[11px] font-medium text-[var(--color-text-primary)]">
                          {a.name}
                        </span>
                      </div>
                    )}
                    <button
                      type="button"
                      onClick={() => removeAttachment(a.id)}
                      className="absolute -right-1.5 -top-1.5 flex h-5 w-5 items-center justify-center rounded-full bg-[var(--color-accent)] text-[var(--color-on-accent)] transition-colors hover:bg-[var(--color-error)]"
                      title={`Remove ${a.name}`}
                      aria-label={`Remove ${a.name}`}
                    >
                      <X className="h-3 w-3" />
                    </button>
                  </div>
                ))}
                <span className="text-[10px] font-medium text-[var(--color-text-disabled)]">
                  {stagedImageCount}/{MAX_IMAGES_PER_MESSAGE} images · {stagedDocumentCount}/{MAX_DOCUMENTS_PER_MESSAGE} documents • each under 20 MB
                </span>
              </div>
            )}
            {attachmentError && (
              <div className="px-3 pt-2.5">
                <R1Error message={attachmentError} />
              </div>
            )}

            {/* Mobile secondary tools — model, persona, power and the API key.
                Hidden by default behind the dedicated toggle in the controls
                row below, so the focused composer is just the field and Send.
                Three controls to a row keeps every tap target ≥44px on a
                320px screen. */}
            {toolsOpen && (
              <div id="r1-mobile-tools" className="space-y-2 px-3 pt-3 md:hidden">
                <div className="flex gap-2">
                  <ModelSelector
                    state={tutorModels.state}
                    loading={tutorModels.loading}
                    saving={tutorModels.saving}
                    select={tutorModels.select}
                    className="min-w-0 flex-1"
                  />
                  <Select
                    size="sm"
                    className="min-w-0 flex-1"
                    value={selectedPersona}
                    onChange={(e) => setSelectedPersona(e.target.value as PersonaType)}
                    aria-label="Persona"
                  >
                    {Object.entries(SYSTEM_PERSONAS).map(([key, val]) => (
                      <option key={key} value={key}>{val.name}</option>
                    ))}
                  </Select>
                  <Select
                    size="sm"
                    className="min-w-0 flex-1"
                    value={selectedPower}
                    onChange={(e) => handlePowerChange(e.target.value as PowerMode)}
                    aria-label="Power mode"
                    title={`${currentPower.label}: ${currentPower.hint} — presentation style only, AI inference is identical across all modes`}
                  >
                    {POWER_PRESETS.map((p) => (
                      <option key={p.id} value={p.id}>{p.label}</option>
                    ))}
                  </Select>
                </div>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => setIsSettingsOpen(true)}
                  className="h-9 w-full gap-1.5 text-xs"
                  title={hasApiKey ? 'Change Gemini API Key' : 'Set Gemini API Key'}
                >
                  {hasApiKey ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Key className="h-3.5 w-3.5" aria-hidden="true" />}
                  API key
                </Button>
              </div>
            )}

            {/* Message input — grows vertically with content */}
            <textarea
              ref={textareaRef}
              rows={1}
              value={inputValue}
              onChange={handleInputChange}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                  e.preventDefault();
                  handleSend();
                }
              }}
              placeholder={hasApiKey ? `Ask Gemini (${SYSTEM_PERSONAS[selectedPersona].name})...` : 'Enter your Gemini API key to start...'}
              className="block max-h-[200px] w-full resize-none overflow-y-auto bg-transparent px-4 pb-1 pt-3.5 text-[15px] leading-6 text-[var(--color-text-primary)] placeholder:text-[var(--color-text-disabled)] focus:outline-none disabled:opacity-60"
              disabled={isLoading || historyLoading}
            />

            {/* Composer controls — compact and integrated. Wraps on mobile too:
                an admin's extra "Work" button would otherwise push Send out of
                the card on a 320px screen. */}
            <div className="flex flex-wrap items-center gap-1 px-2.5 pb-2.5 pt-2 md:gap-1.5">
              {/* Model selector (hidden on mobile) */}
              <ModelSelector
                state={tutorModels.state}
                loading={tutorModels.loading}
                saving={tutorModels.saving}
                select={tutorModels.select}
                className="hidden w-auto md:flex"
              />

              {/* Power / mode selector (mobile shows it in the row above) */}
              <div className="hidden md:block">
                <Select
                  size="sm"
                  className="w-auto"
                  value={selectedPower}
                  onChange={(e) => handlePowerChange(e.target.value as PowerMode)}
                  aria-label="Power mode"
                  title={`${currentPower.label}: ${currentPower.hint} — presentation style only, AI inference is identical across all modes`}
                >
                  {POWER_PRESETS.map((p) => (
                    <option key={p.id} value={p.id}>{p.label}</option>
                  ))}
                </Select>
              </div>

              {/* Desktop spacer — pushes the right-hand controls to the far side */}
              <div className="hidden min-w-0 flex-1 md:block" />

              {/* Secondary-tools toggle (mobile only) — deliberately placed at
                  the inline-start while Send stays pinned to the end, so the
                  two can never be confused for one another. */}
              <Button
                size="sm"
                variant="ghost"
                onClick={() => setToolsOpen((v) => !v)}
                aria-expanded={toolsOpen}
                aria-controls="r1-mobile-tools"
                aria-label="Conversation tools: model, persona, power and API key"
                title="Model, persona & power"
                className={cn('h-11 w-11 shrink-0 p-0 md:hidden', toolsOpen && 'text-primary')}
              >
                <SlidersHorizontal className="h-4 w-4" aria-hidden="true" />
              </Button>

              {/* API Key control — desktop only; the mobile copy lives inside
                  the tools panel behind the toggle. */}
              <Button
                size="sm"
                variant="outline"
                onClick={() => setIsSettingsOpen(true)}
                className="hidden h-8 shrink-0 gap-1.5 text-xs md:inline-flex"
                title={hasApiKey ? 'Change Gemini API Key' : 'Set Gemini API Key'}
              >
                {hasApiKey ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Key className="h-3.5 w-3.5" aria-hidden="true" />}
                API key
              </Button>

              {/* Attach images, PDFs and documents */}
              <input
                ref={fileInputRef}
                type="file"
                accept={CHAT_FILE_ACCEPT}
                multiple
                hidden
                onChange={(e) => void handleFiles(e.target.files)}
              />
              <Button
                size="sm"
                variant="ghost"
                onClick={() => fileInputRef.current?.click()}
                disabled={isLoading || attachments.length >= MAX_IMAGES_PER_MESSAGE + MAX_DOCUMENTS_PER_MESSAGE}
                title={`Attach images, PDFs and documents (max ${MAX_IMAGES_PER_MESSAGE} images, ${MAX_DOCUMENTS_PER_MESSAGE} documents, each under 20 MB)`}
                aria-label="Attach images and documents"
                className="order-2 h-11 w-11 shrink-0 p-0 md:order-none md:h-8 md:w-8"
              >
                <Paperclip className="h-4 w-4" aria-hidden="true" />
              </Button>

              {/* More actions: export / clear */}
              <div className="relative order-3 shrink-0 md:order-none" ref={menuRef}>
                <Button
                  size="sm"
                  variant="ghost"
                  onClick={() => setMenuOpen((v) => !v)}
                  aria-expanded={menuOpen}
                  aria-label="More options"
                  title="More options"
                  className="h-11 w-11 p-0 md:h-8 md:w-8"
                >
                  <MoreHorizontal className="h-4 w-4" aria-hidden="true" />
                </Button>
                {menuOpen && (
                  <div className="absolute bottom-full right-0 z-20 mb-1.5 w-48 overflow-hidden rounded-[var(--radius-element,8px)] border border-[var(--color-border)] bg-[var(--color-background-card)] shadow-[var(--shadow-medium)]">
                    <button
                      type="button"
                      onClick={() => {
                        handleExportTranscript();
                        setMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2 px-3 py-2.5 text-xs font-medium text-[var(--color-text-primary)] transition-colors hover:bg-[var(--color-background-hover)]"
                    >
                      <Download className="h-3.5 w-3.5 text-[var(--color-text-disabled)]" /> Export transcript
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        handleNewChat();
                        setMenuOpen(false);
                      }}
                      className="flex w-full items-center gap-2 border-t border-[var(--color-border)] px-3 py-2.5 text-xs font-medium text-[var(--color-text-primary)] transition-colors hover:bg-[var(--color-background-hover)]"
                    >
                      <RotateCcw className="h-3.5 w-3.5 text-[var(--color-text-disabled)]" /> New chat
                    </button>
                  </div>
                )}
              </div>

              {/* Send */}
              <Button
                size="sm"
                onClick={handleSend}
                disabled={(!inputValue.trim() && attachments.length === 0) || isLoading || historyLoading}
                aria-label="Send message"
                title="Send message"
                className="order-5 h-11 w-11 shrink-0 ms-auto p-0 transition-transform active:scale-95 md:order-none md:ms-0 md:h-9 md:w-9"
              >
                <ArrowUp className="h-4 w-4" aria-hidden="true" />
              </Button>
            </div>
          </div>

          {/* Composer footer hint */}
          <p className="px-1 pt-2 text-center text-[11px] text-[var(--color-text-disabled)]">
            Study Assistance · R1 University · {currentModelName} · {currentPower.label} presentation
          </p>
        </div>
      </div>
      </div>

      {/* Gemini Key & Model Settings Modal */}
      <GeminiSettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
            selectedModel={selectedModel}
            onSelectModel={(modelId) => {
              const option = tutorModels.state?.options.find((o) => o.modelId === modelId);
              if (option) void tutorModels.select(option.key);
            }}
        onConnectionChanged={() => {
          checkKey();
        }}
      />
    </div>
  );
}
