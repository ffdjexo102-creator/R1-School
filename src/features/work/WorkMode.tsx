'use client';

/**
 * Work Mode — AI-powered project work INSIDE the R1 Assistant.
 *
 * Chat remains the dominant interface; Files / Preview / TODO are
 * supporting panels around the same conversation. Normal Assistant chat is
 * untouched — this component only renders when the user enters Work Mode.
 *
 * Engine: OpenCode via /api/work/projects/[id]/agent (user's Zen key,
 * dynamic model catalog). Gemini is never involved in Work Mode.
 */

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Bot,
  Check,
  Copy,
  ExternalLink,
  Eye,
  EyeOff,
  FileCode2,
  FolderPlus,
  Key,
  Loader2,
  PanelRightClose,
  PanelRightOpen,
  Plus,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { ConfirmDialog, useConfirm } from '@/components/ui/useConfirm';
import { useI18n } from '@/lib/i18n/provider';
import { cn } from '@/lib/utils';
import { MarkdownRenderer } from '@/components/ai/MarkdownRenderer';
import { ModelSelector } from '@/components/ai/ModelSelector';
import { useAuth } from '@/context/AuthContext';
import type {
  AgentToolEvent,
  AgentUsage,
  TreeNode,
  WorkChatMessage,
  WorkProject,
  ZenModel,
} from '@/features/work/types';
import {
  checkZenConnection,
  connectZen,
  createWorkProject,
  deleteWorkProject,
  fetchTree,
  listWorkProjects,
  listZenModels,
  sendWorkMessage,
  updateWorkProject,
} from '@/features/work/api';
import { FilesPanel } from '@/features/work/FilesPanel';
import { PreviewPane } from '@/features/work/PreviewPane';
import { TodoPanel } from '@/features/work/TodoPanel';
import {
  createAiConversation,
  getAiMessages,
  listAiConversations,
  saveAiMessage,
} from '@/lib/supabase/ai-tutor';

interface Props {
  onExit: () => void;
}

type MobileView = 'chat' | 'files' | 'preview' | 'todos';

const LS_WIDTH = 'r1-work-files-width';
const LS_PROJECT = 'r1-work-project';

function newId(prefix: string): string {
  try {
    return `${prefix}-${crypto.randomUUID().slice(0, 8)}`;
  } catch {
    return `${prefix}-${Date.now().toString(36)}`;
  }
}

/** Compact real engine numbers: "12.4k in · 3.2k out · $0.041". Never invented. */
function formatUsage(u: AgentUsage): string {
  const k = (n: number): string => (n >= 1000 ? `${(n / 1000).toFixed(1)}k` : `${n}`);
  const parts = [`${k(u.input)} in`, `${k(u.output)} out`];
  if (u.reasoning > 0) parts.push(`${k(u.reasoning)} reasoning`);
  if (u.cost > 0) parts.push(u.cost < 1 ? `$${u.cost.toFixed(3)}` : `$${u.cost.toFixed(2)}`);
  return parts.join(' · ');
}

export function WorkMode({ onExit }: Props) {
  const { user } = useAuth();
  const { t } = useI18n();
  const { open, dialogProps, confirm, close } = useConfirm();
  // ── Projects ──────────────────────────────────────────────────────────
  const [projects, setProjects] = useState<WorkProject[]>([]);
  const [activeProjectId, setActiveProjectId] = useState<string | null>(null);
  const [projectsLoading, setProjectsLoading] = useState(true);
  const [newProjectName, setNewProjectName] = useState('');
  const [showNewProject, setShowNewProject] = useState(false);
  const [projectError, setProjectError] = useState<string | null>(null);

  // ── Engine (Zen) ──────────────────────────────────────────────────────
  const [zenConnected, setZenConnected] = useState(false);
  const [zenChecking, setZenChecking] = useState(true);
  const [zenKey, setZenKey] = useState('');
  const [zenKeyVisible, setZenKeyVisible] = useState(false);
  const [zenError, setZenError] = useState<string | null>(null);
  // Message typed before a verified key existed (or after the key was
  // revoked mid-session). Kept verbatim and NEVER auto-submitted: the user
  // must explicitly press Send after connecting.
  const [pendingComposer, setPendingComposer] = useState<string | null>(null);
  const [models, setModels] = useState<ZenModel[]>([]);
  const [selectedModelId, setSelectedModelId] = useState('');

  // ── Chat / session ────────────────────────────────────────────────────
  const [messages, setMessages] = useState<WorkChatMessage[]>([]);
  const [transcripts, setTranscripts] = useState<Record<string, WorkChatMessage[]>>({});
  const [sessionIds, setSessionIds] = useState<Record<string, string>>({});
  const [convIds, setConvIds] = useState<Record<string, string>>({});
  const [composer, setComposer] = useState('');
  const [working, setWorking] = useState(false);
  const [chatError, setChatError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);

  // ── Panels (right inspector: Files / Preview / TODO) ───────────────────
  const [tree, setTree] = useState<TreeNode[]>([]);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [inspectorTab, setInspectorTab] = useState<'files' | 'preview' | 'todos'>('files');
  const [inspectorWidth, setInspectorWidth] = useState(288);
  const [mobileView, setMobileView] = useState<MobileView>('chat');
  const [previewSignal, setPreviewSignal] = useState(0);
  const [todoSignal, setTodoSignal] = useState(0);
  const [usage, setUsage] = useState<AgentUsage | null>(null);
  const resizing = useRef(false);

  const activeProject = projects.find((p) => p.id === activeProjectId) ?? null;

  const scrollBottom = useCallback(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, []);

  useEffect(() => {
    scrollBottom();
  }, [messages.length, working, scrollBottom]);

  /* ── Boot: Zen status + models + projects ─────────────────────────── */
  useEffect(() => {
    let cancelled = false;
    (async () => {
      setZenChecking(true);
      const ok = await checkZenConnection();
      if (cancelled) return;
      setZenConnected(ok);
      setZenChecking(false);
      if (ok) {
        const { models: ms } = await listZenModels();
        if (!cancelled) setModels(ms);
      }
      const res = await listWorkProjects();
      if (cancelled) return;
      setProjectsLoading(false);
      if (res.projects) {
        setProjects(res.projects);
        let saved: string | null = null;
        try {
          saved = window.localStorage.getItem(LS_PROJECT);
        } catch {
          saved = null;
        }
        const initial = res.projects.some((p) => p.id === saved) ? saved : (res.projects[0]?.id ?? null);
        setActiveProjectId(initial);
      } else {
        setProjectError(res.error?.message ?? 'Could not load projects.');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    try {
      const w = Number(window.localStorage.getItem(LS_WIDTH));
      if (Number.isFinite(w) && w >= 220 && w <= 440) setInspectorWidth(w);
    } catch {
      // Default width stands.
    }
  }, []);

  /* ── Project open: tree + transcript restore ──────────────────────── */
  useEffect(() => {
    let stop = false;
    if (!activeProjectId) {
      setTree([]);
      setMessages([]);
      return;
    }
    try {
      window.localStorage.setItem(LS_PROJECT, activeProjectId);
    } catch {
      // UX cache only.
    }
    setMessages(transcripts[activeProjectId] ?? []);
    (async () => {
      const t = await fetchTree(activeProjectId);
      if (!stop && t.tree) setTree(t.tree);
      // Restore the latest persisted work transcript for this project.
      if (!transcripts[activeProjectId]) {
        try {
          const convs = await listAiConversations();
          const match = convs.find(
            (c) =>
              (c.metadata as { workProjectId?: string } | undefined)?.workProjectId === activeProjectId
          );
          if (match && !stop) {
            const rows = await getAiMessages(match.id);
            if (!stop && rows.length > 0) {
              const restored: WorkChatMessage[] = rows.map((r) => ({
                id: r.id,
                role: r.role === 'assistant' ? 'agent' : 'user',
                text: r.content,
                at: new Date(r.created_at).getTime() || Date.now(),
              }));
              setTranscripts((prev) => ({ ...prev, [activeProjectId]: restored }));
              setMessages(restored);
              const sid = (match.metadata as { workSessionId?: string } | undefined)?.workSessionId;
              if (sid) setSessionIds((prev) => ({ ...prev, [activeProjectId]: sid }));
              setConvIds((prev) => ({ ...prev, [activeProjectId]: match.id }));
            }
          }
        } catch {
          // Transcript restore is best-effort; the session still works.
        }
      }
    })();
    return () => {
      stop = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeProjectId]);

  const persistWorkMessage = useCallback(
    async (projectId: string, msg: { role: 'user' | 'agent'; text: string }) => {
      if (!user) return;
      try {
        let convId = convIds[projectId];
        if (!convId) {
          const project = projects.find((p) => p.id === projectId);
          const conv = await createAiConversation({
            userId: user.id,
            title: `Work: ${(project?.name ?? 'Project').slice(0, 50)}`,
            modelName: selectedModelId || 'zen',
            persona: 'tutor',
            powerMode: 'max',
          });
          convId = conv.id;
          setConvIds((prev) => ({ ...prev, [projectId]: convId as string }));
        }
        await saveAiMessage(
          convId,
          {
            role: msg.role === 'agent' ? 'assistant' : 'user',
            content: msg.text,
            metadata: {
              workProjectId: projectId,
              workSessionId: sessionIds[projectId] ?? null,
              model: selectedModelId || null,
            },
          },
          { modelName: selectedModelId || 'zen', persona: 'tutor', powerMode: 'max' }
        );
      } catch {
        // Transcript persistence is best-effort.
      }
    },
    [convIds, projects, selectedModelId, sessionIds, user]
  );

  /* ── Projects ───────────────────────────────────────────────────── */
  const handleCreateProject = useCallback(async () => {
    const name = newProjectName.trim();
    if (!name) return;
    setProjectError(null);
    const res = await createWorkProject({ name: name.slice(0, 80) });
    if (res.error || !res.project) {
      setProjectError(res.error?.message ?? 'Could not create the project.');
      return;
    }
    setProjects((prev) => [res.project as WorkProject, ...prev]);
    setActiveProjectId((res.project as WorkProject).id);
    setNewProjectName('');
    setShowNewProject(false);
  }, [newProjectName]);

  const handleDeleteProject = useCallback(() => {
    if (!activeProjectId) return;
    confirm({
      title: t('work.deleteProjectTitle'),
      message: t('work.deleteProjectConfirm'),
      confirmLabel: t('common.delete'),
      destructive: true,
      onConfirm: async () => {
        const res = await deleteWorkProject(activeProjectId);
        if (res.error) {
          setProjectError(res.error.message);
          return;
        }
        setProjects((prev) => prev.filter((p) => p.id !== activeProjectId));
        setActiveProjectId(null);
      },
    });
  }, [activeProjectId, confirm, t]);

  const handleToggleVisibility = useCallback(async () => {
    if (!activeProject || activeProject.role === 'viewer') return;
    const next = activeProject.visibility === 'private' ? 'public' : 'private';
    const res = await updateWorkProject(activeProject.id, { visibility: next });
    if (res.project) setProjects((prev) => prev.map((p) => (p.id === activeProject.id ? (res.project as WorkProject) : p)));
  }, [activeProject]);

  /* ── Zen ────────────────────────────────────────────────────────── */
  const handleConnectZen = useCallback(async () => {
    const key = zenKey.trim();
    if (!key) return;
    setZenError(null);
    const res = await connectZen(key);
    if (!res.ok) {
      setZenError(res.error ?? 'Could not connect.');
      return;
    }
    setZenKey('');
    setZenConnected(true);
    // Restore text the user typed while locked. Deliberately NOT submitted:
    // the user must explicitly press Send again. No API request happens here.
    if (pendingComposer) {
      setComposer(pendingComposer);
      setPendingComposer(null);
    }
    const { models: ms } = await listZenModels();
    setModels(ms);
  }, [zenKey, pendingComposer]);

  /* ── Chat ───────────────────────────────────────────────────────── */
  const appendMessage = useCallback(
    (projectId: string, msg: WorkChatMessage) => {
      setTranscripts((prev) => ({ ...prev, [projectId]: [...(prev[projectId] ?? []), msg] }));
      setMessages((prev) => [...prev, msg]);
    },
    []
  );

  const handleSend = useCallback(async () => {
    const text = composer.trim();
    if (!text || working || !activeProjectId) return;
    if (!zenConnected) {
      setChatError('Connect your OpenCode Zen key to use the Work Mode agent.');
      return;
    }
    setChatError(null);
    setWorking(true);
    setComposer('');
    const userMsg: WorkChatMessage = { id: newId('user'), role: 'user', text, at: Date.now() };
    appendMessage(activeProjectId, userMsg);
    void persistWorkMessage(activeProjectId, { role: 'user', text });

    const model = models.find((m) => m.id === selectedModelId);
    const res = await sendWorkMessage(activeProjectId, {
      message: text,
      sessionId: sessionIds[activeProjectId],
      model: model?.id || undefined,
    });
    setWorking(false);
    if (res.error || !res.data) {
      // Key removed/revoked/expired mid-session: re-lock immediately so the
      // setup UI returns; the typed text is preserved, never auto-sent.
      if (res.error?.code === 'zen_key_required') {
        setPendingComposer(text);
        setZenConnected(false);
      }
      setChatError(res.error?.message ?? 'The agent did not respond.');
      return;
    }
    const data = res.data;
    if (data.sessionId) setSessionIds((prev) => ({ ...prev, [activeProjectId]: data.sessionId }));
    setUsage({ ...data.usage, model: data.model ?? model?.label });
    const tools: AgentToolEvent[] = (data.tools ?? []).map((t) => ({ name: t.name, ok: t.ok, summary: t.summary }));
    const agentMsg: WorkChatMessage = {
      id: newId('agent'),
      role: 'agent',
      text: data.reply || 'Done.',
      tools: tools.length ? tools : undefined,
      at: Date.now(),
    };
    appendMessage(activeProjectId, agentMsg);
    void persistWorkMessage(activeProjectId, { role: 'agent', text: agentMsg.text });
    if (data.tree) setTree(data.tree);
    if (tools.some((t) => t.name.includes('todo'))) setTodoSignal((s) => s + 1);
    if (data.preview) {
      setPreviewSignal((s) => s + 1);
      setInspectorOpen(true);
      setInspectorTab('preview');
      if (window.innerWidth < 768) setMobileView('preview');
    }
  }, [composer, working, activeProjectId, zenConnected, models, selectedModelId, sessionIds, appendMessage, persistWorkMessage]);

  /* ── Inspector resize ───────────────────────────────────────────────── */
  const onResizeStart = (e: React.MouseEvent) => {
    e.preventDefault();
    resizing.current = true;
    const startX = e.clientX;
    const startW = inspectorWidth;
    const onMove = (ev: MouseEvent) => {
      if (!resizing.current) return;
      const next = Math.min(440, Math.max(220, startW - (ev.clientX - startX)));
      setInspectorWidth(next);
    };
    const onUp = () => {
      resizing.current = false;
      document.removeEventListener('mousemove', onMove);
      document.removeEventListener('mouseup', onUp);
      setInspectorWidth((w) => {
        try {
          window.localStorage.setItem(LS_WIDTH, String(w));
        } catch {
          // UX cache only.
        }
        return w;
      });
    };
    document.addEventListener('mousemove', onMove);
    document.addEventListener('mouseup', onUp);
  };

  const copyText = (id: string, text: string) => {
    void navigator.clipboard?.writeText(text).catch(() => null);
    setCopiedId(id);
    window.setTimeout(() => setCopiedId(null), 2000);
  };

  /* ── Render (connected workspace; the gate above handles setup) ─────── */
  const chatColumn = (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* Project bar */}
      <div className="flex shrink-0 flex-wrap items-center gap-2 border-b border-[var(--color-border)] px-3 py-2">
        <Select
          aria-label="Project"
          className="h-8 min-w-[140px] max-w-[220px] flex-1 text-xs"
          value={activeProjectId ?? ''}
          onChange={(e) => setActiveProjectId(e.target.value || null)}
        >
          <option value="">Select project…</option>
          {projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.name}
            </option>
          ))}
        </Select>
        <button
          type="button"
          onClick={() => setShowNewProject((v) => !v)}
          aria-label="New project"
          title="New project"
          className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-element,8px)] text-[var(--color-text-secondary)] hover:bg-[var(--color-background-hover)] hover:text-[var(--color-text-primary)]"
        >
          {showNewProject ? <X className="h-4 w-4" /> : <FolderPlus className="h-4 w-4" />}
        </button>
        {activeProject && (
          <>
            <button
              type="button"
              onClick={() => void handleToggleVisibility()}
              title={activeProject.visibility === 'private' ? 'Private — click to make public' : 'Public — click to make private'}
              className={cn(
                'hidden h-6 items-center rounded-full px-2 text-[10px] font-bold uppercase tracking-wider sm:flex',
                activeProject.visibility === 'private'
                  ? 'bg-[var(--color-background-surface)] text-[var(--color-text-secondary)]'
                  : 'bg-[var(--color-success-muted)] text-[var(--color-on-success-muted)]'
              )}
            >
              {activeProject.visibility}
            </button>
            <button
              type="button"
              onClick={() => void handleDeleteProject()}
              aria-label="Delete project"
              title="Delete project"
              className="flex h-8 w-8 items-center justify-center rounded-[var(--radius-element,8px)] text-[var(--color-text-secondary)] hover:bg-[var(--color-error-muted)] hover:text-[var(--color-error)]"
            >
              <Trash2 className="h-3.5 w-3.5" />
            </button>
          </>
        )}
        <div className="min-w-0 flex-1" />
        <span className="hidden text-[11px] text-[var(--color-text-disabled)] sm:inline">
          {models.length > 0 ? `${models.length} models` : zenChecking ? '…' : 'catalog unavailable'}
        </span>
      </div>

      {showNewProject && (
        <div className="flex shrink-0 gap-2 border-b border-[var(--color-border)] px-3 py-2">
          <Input
            autoFocus
            value={newProjectName}
            onChange={(e) => setNewProjectName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') void handleCreateProject();
              if (e.key === 'Escape') setShowNewProject(false);
            }}
            placeholder="Project name, e.g. Landing page"
            aria-label="New project name"
            className="h-8 text-xs"
          />
          <Button size="sm" onClick={() => void handleCreateProject()} disabled={!newProjectName.trim()}>
            <Plus className="h-4 w-4" />
          </Button>
        </div>
      )}
      {projectError && (
        <p role="alert" className="shrink-0 border-b border-[var(--color-border)] px-3 py-1.5 text-[11px] text-[var(--color-error)]">
          {projectError}
        </p>
      )}

      {zenChecking || projectsLoading ? (
        <div className="flex flex-1 items-center justify-center">
          <Loader2 className="h-5 w-5 animate-spin text-[var(--color-text-secondary)]" />
        </div>
      ) : !activeProject ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 p-6 text-center">
          <FileCode2 className="h-8 w-8 text-[var(--color-text-disabled)]" />
          <p className="text-sm font-medium text-[var(--color-text-primary)]">No project selected</p>
          <p className="max-w-xs text-xs text-[var(--color-text-secondary)]">
            Create a project above, then describe what to build — the agent creates files, tracks TODOs, and
            shows a live preview.
          </p>
        </div>
      ) : (
        <>
          <div ref={scrollRef} className="work-scroll min-h-0 flex-1 overflow-y-auto overflow-x-hidden">
            <div className="mx-auto w-full max-w-3xl space-y-7 px-4 py-6 sm:px-6">
              {messages.length === 0 && (
                <div className="py-8 text-center">
                  <p className="text-[15px] font-semibold text-[var(--color-text-primary)]">
                    What should we build in {activeProject.name}?
                  </p>
                  <p className="mx-auto mt-1 max-w-sm text-[13px] text-[var(--color-text-secondary)]">
                    For example: “Create a landing page for R1 University.” The agent plans, writes files,
                    and previews the result.
                  </p>
                </div>
              )}
              {messages.map((msg) => (
                <div key={msg.id} className={cn('flex gap-3', msg.role === 'user' ? 'justify-end' : 'justify-start')}>
                  {msg.role === 'agent' && (
                    <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-element,8px)] border border-[var(--color-border)] bg-[var(--color-accent-muted)]">
                      <Bot className="h-3.5 w-3.5 text-[var(--color-accent)]" />
                    </div>
                  )}
                  <div className={cn('group min-w-0', msg.role === 'agent' ? 'flex-1' : 'max-w-[85%] sm:max-w-[75%]')}>
                    <div
                      className={cn(
                        msg.role === 'agent'
                          ? 'text-[15px] leading-7 text-[var(--color-text-primary)]'
                          : 'inline-block break-words rounded-[var(--radius-element,8px)] border border-[var(--color-border)] bg-[var(--color-background-surface)] px-4 py-2.5 text-[15px] leading-7 text-[var(--color-text-primary)]'
                      )}
                    >
                      {msg.role === 'agent' ? (
                        <MarkdownRenderer content={msg.text} />
                      ) : (
                        <div className="whitespace-pre-wrap break-words font-normal">{msg.text}</div>
                      )}
                    </div>
                    {msg.tools && msg.tools.length > 0 && (
                      <ul className="mt-1.5 space-y-1">
                        {msg.tools.map((t, i) => (
                          <li
                            key={i}
                            className={cn(
                              'flex items-center gap-1.5 truncate rounded-md border px-2 py-1 text-[11px]',
                              t.ok
                                ? 'border-[var(--color-border)] bg-[var(--color-background-surface)] text-[var(--color-text-secondary)]'
                                : 'border-[var(--color-border-error)] bg-[var(--color-error-muted)] text-[var(--color-on-error-muted)]'
                            )}
                            title={t.summary}
                          >
                            {t.ok ? <Check className="h-3 w-3 shrink-0" /> : <AlertCircle className="h-3 w-3 shrink-0" />}
                            <span className="truncate">
                              {t.name}: {t.summary}
                            </span>
                          </li>
                        ))}
                      </ul>
                    )}
                    <div className={cn('mt-1 flex items-center gap-2 text-[10px] text-[var(--color-text-disabled)]', msg.role === 'user' && 'justify-end')}>
                      <span>{new Date(msg.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                      <button
                        onClick={() => copyText(msg.id, msg.text)}
                        className="flex items-center gap-1 opacity-0 transition-opacity hover:text-[var(--color-text-primary)] focus:opacity-100 group-hover:opacity-100"
                      >
                        {copiedId === msg.id ? <Check className="h-3 w-3 text-[var(--color-success)]" /> : <Copy className="h-3 w-3" />}
                      </button>
                    </div>
                  </div>
                </div>
              ))}
              {working && (
                <div className="flex items-center gap-3">
                  <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-[var(--radius-element,8px)] border border-[var(--color-border)] bg-[var(--color-accent-muted)]">
                    <Bot className="h-3.5 w-3.5 text-[var(--color-accent)]" />
                  </div>
                  <div className="flex items-center gap-1.5 rounded-full border border-[var(--color-border)] bg-[var(--color-background-card)] px-4 py-2.5">
                    <div className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--color-accent)]" />
                    <div className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--color-accent)] [animation-delay:0.15s]" />
                    <div className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--color-accent)] [animation-delay:0.3s]" />
                  </div>
                </div>
              )}
            </div>
          </div>

          {chatError && (
            <p role="alert" className="mx-auto w-full max-w-3xl shrink-0 px-4 pb-1 text-xs text-[var(--color-error)] sm:px-6">
              {chatError}
            </p>
          )}

          <div className="shrink-0">
            <div className="mx-auto w-full max-w-3xl px-3 pb-4 pt-2 sm:px-6">
              <div className="rounded-[var(--radius-container,12px)] border border-[var(--color-border-control)] bg-[var(--color-background-card)] transition-colors focus-within:border-transparent focus-within:ring-2 focus-within:ring-[var(--color-accent)]">
                <textarea
                  rows={1}
                  value={composer}
                  onChange={(e) => setComposer(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey) {
                      e.preventDefault();
                      void handleSend();
                    }
                  }}
                  placeholder="Describe what to build or change…"
                  aria-label="Work Mode message"
                  className="block max-h-[160px] w-full resize-none overflow-y-auto bg-transparent px-4 pb-1 pt-3.5 text-[15px] leading-6 text-[var(--color-text-primary)] placeholder:text-[var(--color-text-disabled)] focus:outline-none disabled:opacity-60"
                  disabled={working}
                />
                <div className="flex items-center gap-1.5 px-2.5 pb-2.5 pt-1">
                  {/* Shared ModelSelector in external mode: Work Mode's live
                      Zen catalog is a closed list (not the per-feature store). */}
                  <ModelSelector
                    aria-label="Agent model"
                    options={[
                      { key: '', label: 'Auto model' },
                      ...models.map((m) => ({ key: m.id, label: m.label })),
                    ]}
                    value={selectedModelId}
                    onChange={setSelectedModelId}
                    className="h-8 min-w-0 max-w-[150px] flex-1 text-xs sm:max-w-[190px]"
                  />
                  {usage && (
                    <span
                      className="hidden min-w-0 flex-1 truncate text-center font-mono text-[10px] text-[var(--color-text-disabled)] sm:inline"
                      title={usage.model ? `Last reply · ${usage.model}` : 'Last reply token usage from the engine'}
                    >
                      {formatUsage(usage)}
                    </span>
                  )}
                  <div className="flex-1 sm:hidden" />
                  <button
                    type="button"
                    onClick={() => void handleSend()}
                    disabled={!composer.trim() || working}
                    aria-label="Send to agent"
                    className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-[var(--radius-element,8px)] bg-[var(--color-accent)] text-[var(--color-on-accent)] shadow-[var(--shadow-low)] transition-all hover:bg-[var(--color-accent-hover)] active:scale-95 disabled:pointer-events-none disabled:opacity-40"
                  >
                    <Send className="h-4 w-4" />
                  </button>
                </div>
              </div>
              <p className="px-1 pt-2 text-center text-[10px] font-medium text-[var(--color-text-disabled)]">
                R1 Work agent{selectedModelId ? ` · ${selectedModelId}` : ' · auto model'}
              </p>
            </div>
          </div>
        </>
      )}
    </div>
  );

  const inspector = activeProject && (
    <aside
      aria-label="Project inspector"
      style={{ width: inspectorWidth }}
      className="hidden min-h-0 shrink-0 flex-col border-l border-[var(--color-border)] bg-[var(--color-background-card)] md:flex"
    >
      <div className="flex shrink-0 items-center gap-1 border-b border-[var(--color-border)] px-2 py-1.5" role="tablist" aria-label="Inspector">
        {(
          [
            { id: 'files', label: 'Files' },
            { id: 'preview', label: 'Preview' },
            { id: 'todos', label: 'TODO' },
          ] as { id: 'files' | 'preview' | 'todos'; label: string }[]
        ).map((t) => (
          <button
            key={t.id}
            type="button"
            role="tab"
            aria-selected={inspectorTab === t.id}
            onClick={() => setInspectorTab(t.id)}
            className={cn(
              'flex-1 rounded-[var(--radius-element,6px)] px-2 py-1.5 text-xs font-semibold transition-colors',
              inspectorTab === t.id
                ? 'bg-[var(--color-background-surface)] text-[var(--color-text-primary)] shadow-[var(--shadow-low)]'
                : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'
            )}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="flex min-h-0 flex-1 flex-col">
        {inspectorTab === 'files' && (
          <FilesPanel
            projectId={activeProject.id}
            tree={tree}
            onTree={setTree}
            onFilesChanged={() => setPreviewSignal((s) => s + 1)}
          />
        )}
        {inspectorTab === 'preview' && <PreviewPane projectId={activeProject.id} refreshSignal={previewSignal} />}
        {inspectorTab === 'todos' && <TodoPanel projectId={activeProject.id} refreshSignal={todoSignal} />}
      </div>
    </aside>
  );

  // ── Mandatory Zen gate: without a VERIFIED key there is no workspace ───
  // Fail-closed: while the connection state is still being checked we know
  // nothing, so the workspace stays hidden here as well (no flash of the
  // workspace on slow networks, hangs, refresh, or stale state).
  // No project UI, no composer, no agent requests — only the locked state.
  if (!zenConnected) {
    return (
      <div className="flex h-full min-h-0 flex-col bg-[var(--color-background-body)]">
        <div className="flex h-11 shrink-0 items-center gap-2 border-b border-[var(--color-border)] px-3">
          <span className="flex items-center gap-1.5 rounded-md bg-[var(--color-accent)] px-2 py-1 text-[11px] font-bold text-[var(--color-on-accent)]">
            <FileCode2 className="h-3.5 w-3.5" /> R1 Work
          </span>
          <span
            className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--color-text-secondary)]"
            title="Work Mode · Beta"
          >
            Beta
          </span>
          <div className="flex-1" />
          <button
            type="button"
            onClick={onExit}
            className="flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-[var(--color-text-secondary)] hover:bg-[var(--color-overlay-hover)]"
          >
            <X className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Exit Work</span>
          </button>
        </div>
        <div className="work-scroll min-h-0 flex-1 overflow-y-auto">
          {zenChecking ? (
            <div className="mx-auto flex w-full max-w-md flex-col items-center gap-3 px-4 py-10 text-center">
              <Loader2 className="h-6 w-6 animate-spin text-[var(--color-text-secondary)]" />
              <p className="text-[13px] font-medium text-[var(--color-text-secondary)]">
                Checking OpenCode Zen connection…
              </p>
            </div>
          ) : (
          <div className="mx-auto w-full max-w-md px-4 py-10">
            <div className="rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-6 text-center">
              <span className="mx-auto flex h-10 w-10 items-center justify-center rounded-[var(--radius-element,8px)] bg-[var(--color-accent)] text-[var(--color-on-accent)]">
                <Key className="h-5 w-5" />
              </span>
              <h2 className="mt-3 text-[15px] font-semibold tracking-tight text-[var(--color-text-primary)]">
                Connect OpenCode Zen to enter Work
              </h2>
              <p className="mt-1 text-[13px] leading-relaxed text-[var(--color-text-secondary)]">
                R1 Work is powered by the OpenCode agent using your own Zen key and quota. Your Gemini key
                cannot unlock Work Assistance. The key is validated and stored server-side, never
                in your browser.
              </p>
              <a
                href="https://opencode.ai/auth"
                target="_blank"
                rel="noopener noreferrer"
                className="mt-3 inline-flex items-center justify-center gap-1.5 rounded-[var(--radius-element,8px)] bg-[var(--color-accent)] px-3 py-2 text-[13px] font-semibold text-[var(--color-on-accent)] transition-all hover:brightness-110"
              >
                Get OpenCode Zen API Key <ExternalLink className="h-3.5 w-3.5" />
              </a>
              {pendingComposer != null && (
                <p className="mt-3 rounded-[var(--radius-element,8px)] border border-[var(--color-border-accent)] bg-[var(--color-accent-muted)] px-3 py-2 text-xs text-[var(--color-text-accent)]">
                  Your message was kept — connect your key, then press Send to run it. Nothing has been sent.
                </p>
              )}
              <div className="mt-4 flex gap-2">
                <Input
                  type={zenKeyVisible ? 'text' : 'password'}
                  aria-label="OpenCode Zen API key"
                  placeholder="Paste Zen key…"
                  value={zenKey}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(e) => setZenKey(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') void handleConnectZen();
                  }}
                />
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => setZenKeyVisible((v) => !v)}
                  aria-label={zenKeyVisible ? 'Hide API key' : 'Show API key'}
                  title={zenKeyVisible ? 'Hide API key' : 'Show API key'}
                >
                  {zenKeyVisible ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                </Button>
                <Button onClick={() => void handleConnectZen()} disabled={!zenKey.trim()}>
                  Connect
                </Button>
              </div>
              {zenError && (
                <p role="alert" className="mt-2 text-xs text-[var(--color-text-error)]">
                  {zenError}
                </p>
              )}
            </div>
          </div>
          )}
        </div>
        <p className="shrink-0 border-t border-[var(--color-border)] py-1 text-center text-[10px] text-[var(--color-text-secondary)]">
          Powered by OpenCode
        </p>
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col bg-[var(--color-background-body)]">
      {/* Work bar — slim, keeps the conversation dominant */}
      <div className="flex h-11 shrink-0 items-center gap-2 border-b border-[var(--color-border)] px-3">
        <span className="flex items-center gap-1.5 rounded-md bg-[var(--color-accent)] px-2 py-1 text-[11px] font-bold text-[var(--color-on-accent)]">
          <FileCode2 className="h-3.5 w-3.5" /> R1 Work
        </span>
        <span
          className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--color-text-secondary)]"
          title="Work Mode · Beta"
        >
          Beta
        </span>
        <span className="hidden truncate text-xs text-[var(--color-text-secondary)] sm:inline">
          {activeProject ? activeProject.name : 'Build web projects with the agent'}
        </span>
        <div className="flex-1" />
        {activeProject && (
          <button
            type="button"
            onClick={() => setInspectorOpen((v) => !v)}
            aria-pressed={inspectorOpen}
            title={inspectorOpen ? 'Hide inspector' : 'Show files, preview and TODOs'}
            className="hidden h-8 items-center gap-1 rounded-lg px-2 text-xs font-medium text-[var(--color-text-secondary)] hover:bg-[var(--color-overlay-hover)] md:flex"
          >
            {inspectorOpen ? <PanelRightClose className="h-3.5 w-3.5" /> : <PanelRightOpen className="h-3.5 w-3.5" />}
            Inspector
          </button>
        )}
        <button
          type="button"
          onClick={onExit}
          className="flex h-8 items-center gap-1 rounded-lg px-2 text-xs font-semibold text-[var(--color-text-secondary)] hover:bg-[var(--color-overlay-hover)]"
        >
          <X className="h-3.5 w-3.5" /> <span className="hidden sm:inline">Exit Work</span>
        </button>
      </div>

      {/* Mobile views — chat stays primary */}
      <div className="flex shrink-0 gap-1 border-b border-[var(--color-border)] px-3 py-1.5 md:hidden">
        {(
          [
            { id: 'chat', label: 'Chat' },
            { id: 'files', label: 'Files' },
            { id: 'preview', label: 'Preview' },
            { id: 'todos', label: 'TODO' },
          ] as { id: MobileView; label: string }[]
        ).map((v) => (
          <button
            key={v.id}
            type="button"
            onClick={() => setMobileView(v.id)}
            aria-pressed={mobileView === v.id}
            className={cn(
              'flex-1 rounded-md px-2 py-1.5 text-xs font-semibold',
              mobileView === v.id ? 'bg-[var(--color-accent)] text-[var(--color-on-accent)]' : 'text-[var(--color-text-secondary)]'
            )}
          >
            {v.label}
          </button>
        ))}
      </div>

      {/* Desktop body — conversation first, inspector on the right */}
      <div className="hidden min-h-0 flex-1 md:flex">
        <div className="flex min-w-0 flex-1 flex-col">{chatColumn}</div>
        {activeProject && inspectorOpen && (
          <>
            <div
              role="separator"
              aria-orientation="vertical"
              aria-label="Resize inspector"
              onMouseDown={onResizeStart}
              className="w-1 shrink-0 cursor-col-resize bg-transparent transition-colors hover:bg-[var(--color-accent-muted)]"
            />
            {inspector}
          </>
        )}
      </div>

      {/* Mobile body — one view at a time */}
      <div className="flex min-h-0 flex-1 flex-col md:hidden">
        {mobileView === 'chat' && <div className="flex min-h-0 flex-1 flex-col">{chatColumn}</div>}
        {mobileView === 'files' && activeProject && (
          <div className="flex min-h-0 flex-1 flex-col">
            <FilesPanel projectId={activeProject.id} tree={tree} onTree={setTree} onFilesChanged={() => setPreviewSignal((s) => s + 1)} />
          </div>
        )}
        {mobileView === 'preview' && activeProject && (
          <div className="flex min-h-0 flex-1 flex-col">
            <PreviewPane projectId={activeProject.id} refreshSignal={previewSignal} />
          </div>
        )}
        {mobileView === 'todos' && activeProject && (
          <div className="flex min-h-0 flex-1 flex-col">
            <TodoPanel projectId={activeProject.id} refreshSignal={todoSignal} />
          </div>
        )}
        {!activeProject && mobileView !== 'chat' && (
          <p className="p-6 text-center text-xs text-[var(--color-text-secondary)]">Select or create a project first.</p>
        )}
      </div>

      <p className="shrink-0 border-t border-[var(--color-border)] py-1 text-center text-[10px] text-[var(--color-text-secondary)] md:py-1.5">
        Powered by OpenCode
      </p>

      <ConfirmDialog {...dialogProps} open={open} onCancel={close} />
    </div>
  );
}
