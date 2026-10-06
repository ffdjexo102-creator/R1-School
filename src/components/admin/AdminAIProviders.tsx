'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { R1Section, R1Empty, R1Loading, R1Error, R1Index } from '@/components/r1/R1';
import { R1Field, R1Checkbox, R1Switch } from '@/components/r1/R1Forms';
import { useI18n } from '@/lib/i18n/provider';
import { Loader2, Plus, Pencil, Trash2 } from 'lucide-react';
import { PROVIDERS, type ProviderId } from '@/lib/ai/provider-config';
import { ConfirmDialog, useConfirm } from '@/components/ui/useConfirm';

type MaskedProvider = {
  id: string;
  provider: ProviderId;
  name: string;
  model_id: string;
  base_url: string;
  enabled: boolean;
  has_api_key: boolean;
  api_key_masked: string | null;
  created_at: string;
  updated_at: string;
};

const PROVIDER_LABELS: Record<ProviderId, string> = {
  openai: 'OpenAI',
  openrouter: 'OpenRouter',
  nvidia: 'NVIDIA',
  gemini: 'Gemini',
};

function maskForDisplay(p: MaskedProvider): string {
  return p.has_api_key ? '••••••••••••' : '—';
}

export default function AdminAIProviders() {
  const { t } = useI18n();
  const { open, dialogProps, confirm, close } = useConfirm();
  const [providers, setProviders] = useState<MaskedProvider[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  // Form state
  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<MaskedProvider | null>(null);
  const [form, setForm] = useState({
    provider: 'openai' as ProviderId,
    name: '',
    model_id: '',
    base_url: '',
    api_key: '',
    enabled: true,
  });
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await fetch('/api/admin/ai-providers', { cache: 'no-store' });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(j.error || `Failed to load providers (${res.status})`);
      }
      setProviders(j.providers ?? []);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load providers.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const openAdd = () => {
    setEditing(null);
    setForm({ provider: 'openai', name: '', model_id: '', base_url: '', api_key: '', enabled: true });
    setFormError('');
    setShowForm(true);
  };

  const openEdit = (p: MaskedProvider) => {
    setEditing(p);
    setForm({
      provider: p.provider,
      name: p.name,
      model_id: p.model_id,
      base_url: p.base_url,
      api_key: '', // empty means keep existing; show masked placeholder
      enabled: p.enabled,
    });
    setFormError('');
    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
    setEditing(null);
    setFormError('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        provider: form.provider,
        name: form.name.trim(),
        model_id: form.model_id.trim(),
        base_url: form.base_url.trim(),
        enabled: form.enabled,
      };
      // Only send api_key if user typed something; empty means keep existing on edit
      const keyTrim = form.api_key.trim();
      if (keyTrim) payload.api_key = keyTrim;
      else if (!editing) payload.api_key = null; // on create, no key

      const url = editing ? `/api/admin/ai-providers/${editing.id}` : '/api/admin/ai-providers';
      const method = editing ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        const details = j.details ? `: ${j.details.map((d: { message: string }) => d.message).join(', ')}` : '';
        throw new Error((j.error || 'Failed to save') + details);
      }
      setSuccess(editing ? 'Provider updated.' : 'Provider added.');
      closeForm();
      await load();
      setTimeout(() => setSuccess(''), 3000);
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleEnabled = async (p: MaskedProvider) => {
    setError('');
    try {
      const res = await fetch(`/api/admin/ai-providers/${p.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ enabled: !p.enabled }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || 'Failed to update');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    }
  };

  const handleDelete = (p: MaskedProvider) => {
    confirm({
      title: t('admin.providers.deleteTitle'),
      message: t('admin.providers.deleteConfirm', { name: p.name, provider: p.provider, model: p.model_id }),
      confirmLabel: t('common.delete'),
      destructive: true,
      onConfirm: async () => {
        setError('');
        try {
          const res = await fetch(`/api/admin/ai-providers/${p.id}`, { method: 'DELETE' });
          const j = await res.json().catch(() => ({}));
          if (!res.ok) throw new Error(j.error || 'Failed to delete');
          setSuccess('Provider deleted.');
          await load();
          setTimeout(() => setSuccess(''), 3000);
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Delete failed.');
        }
      },
    });
  };

  if (loading) {
    return <R1Loading label="Loading AI providers" rows={3} />;
  }

  return (
    <R1Section
      label="AI Providers"
      hint={`${providers.length} configured`}
      action={
        <Button onClick={openAdd} size="sm" className="gap-1.5 text-xs">
          <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add provider
        </Button>
      }
    >
      <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
        System-wide model registry — admin only. Students cannot view or modify these settings.
      </p>

      {error && <R1Error message={error} />}
      {success && (
        <p className="mt-3 border-t border-slate-200 pt-3 text-xs font-medium text-slate-700 dark:border-slate-800 dark:text-slate-300" role="status">
          {success}
        </p>
      )}

      {/* List */}
      {providers.length === 0 ? (
        <R1Empty
          title="No providers configured."
          body="Add your first provider to enable centralized model selection. Students will continue to use the current runtime until you activate a new configuration."
          action={
            <Button onClick={openAdd} size="sm" variant="outline" className="gap-1.5 text-xs">
              <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add provider
            </Button>
          }
        />
      ) : (
        <ol className="mt-1">
          {providers.map((p, i) => (
            <li key={p.id} className="border-t border-slate-200 py-4 last:border-b dark:border-slate-800">
              <div className="flex items-start gap-4">
                <R1Index n={i + 1} />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[14px] font-semibold text-slate-900 dark:text-slate-100">{p.name}</p>
                  <p className="mt-0.5 truncate text-xs text-slate-500" dir="ltr">
                    {PROVIDER_LABELS[p.provider]} · <span className="tabular-nums">{p.model_id}</span> · {p.enabled ? 'Enabled' : 'Disabled'}
                  </p>
                  <p className="mt-0.5 truncate text-[11px] tabular-nums text-slate-400" dir="ltr" title={p.base_url}>
                    {p.base_url} · API key {maskForDisplay(p)}{p.has_api_key ? ' · set' : ''}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1">
                  <Button variant="ghost" size="sm" className="h-8 w-8 p-0 text-slate-400 hover:text-slate-700" onClick={() => openEdit(p)} aria-label={`Edit ${p.name}`}>
                    <Pencil className="h-3.5 w-3.5" />
                  </Button>
                  <Button variant="ghost" size="sm" className="h-8 w-8 p-0 text-slate-400 hover:text-red-600" onClick={() => handleDelete(p)} aria-label={`Delete ${p.name}`}>
                    <Trash2 className="h-3.5 w-3.5" />
                  </Button>
                </div>
              </div>
              <div className="mt-2 flex items-center gap-2 pl-11">
                <R1Switch
                  checked={p.enabled}
                  onCheckedChange={() => toggleEnabled(p)}
                  label={p.enabled ? 'Enabled' : 'Disabled'}
                  ariaLabel={`Enable ${p.name}`}
                />
              </div>
            </li>
          ))}
        </ol>
      )}

      {/* Form modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-slate-900/60" onClick={closeForm} aria-hidden />
          <div className="relative max-h-[90vh] w-full max-w-lg overflow-auto rounded-lg border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">AI Providers</p>
            <h2 className="r1-display mt-1 text-[22px] text-slate-900 dark:text-white">
              {editing ? 'Edit provider' : 'Add provider'}
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-slate-500">
              {editing ? 'Update the system-wide provider configuration.' : 'Create a new system-wide provider configuration.'}
            </p>
            <div className="mt-4 space-y-[3px]" aria-hidden="true">
              <div className="r1-rule" />
              <div className="r1-rule-sub" />
            </div>
            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
                <R1Field label="Provider *" htmlFor="ai-provider-kind">
                  <Select
                    id="ai-provider-kind"
                    value={form.provider}
                    onChange={(e) => setForm({ ...form, provider: e.target.value as ProviderId })}
                  >
                    {PROVIDERS.map((id) => (
                      <option key={id} value={id}>
                        {PROVIDER_LABELS[id as ProviderId]}
                      </option>
                    ))}
                  </Select>
                </R1Field>

                <R1Field label="Name *" htmlFor="ai-provider-name">
                  <Input
                    id="ai-provider-name"
                    placeholder="R1 Main Model"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    required
                    maxLength={100}
                  />
                </R1Field>

                <R1Field label="Model ID *" htmlFor="ai-provider-model">
                  <Input
                    id="ai-provider-model"
                    placeholder="google/gemma-4-26b-a4b-it:free"
                    value={form.model_id}
                    onChange={(e) => setForm({ ...form, model_id: e.target.value })}
                    required
                    maxLength={200}
                    className="text-xs tabular-nums"
                    dir="ltr"
                  />
                </R1Field>

                <R1Field label="Base URL *" htmlFor="ai-provider-url">
                  <Input
                    id="ai-provider-url"
                    placeholder="https://openrouter.ai/api/v1"
                    value={form.base_url}
                    onChange={(e) => setForm({ ...form, base_url: e.target.value })}
                    required
                    className="text-xs tabular-nums"
                    dir="ltr"
                  />
                </R1Field>

                <R1Field
                  label="API Key"
                  htmlFor="ai-provider-key"
                  hint={editing && form.api_key === '' ? 'Leave blank to keep existing. Stored securely server-side — never shown in plaintext.' : 'Stored securely server-side. Never shown in plaintext.'}
                >
                  <Input
                    id="ai-provider-key"
                    type="password"
                    placeholder={editing ? '•••••••••••• (unchanged)' : 'sk-...'}
                    value={form.api_key}
                    onChange={(e) => setForm({ ...form, api_key: e.target.value })}
                    className="text-xs tabular-nums"
                    autoComplete="off"
                    dir="ltr"
                  />
                </R1Field>

                <R1Checkbox
                  checked={form.enabled}
                  onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
                  label="Enabled"
                />

                {formError && <R1Error message={formError} />}

                <div className="flex justify-end gap-2 pt-2">
                  <Button type="button" variant="ghost" size="sm" className="text-xs" onClick={closeForm} disabled={submitting}>
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={submitting} className="gap-1.5 text-xs">
                    {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                    {editing ? 'Save changes' : 'Add provider'}
                  </Button>
                </div>
              </form>
          </div>
        </div>
      )}
      <ConfirmDialog {...dialogProps} open={open} onCancel={close} />
    </R1Section>
  );
}
