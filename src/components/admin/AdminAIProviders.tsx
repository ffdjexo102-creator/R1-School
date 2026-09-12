'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Loader2, Plus, Pencil, Trash2, Shield, ExternalLink, EyeOff } from 'lucide-react';
import { PROVIDERS, type ProviderId } from '@/lib/ai/provider-config';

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

const PROVIDER_COLORS: Record<ProviderId, string> = {
  openai: 'bg-emerald-500',
  openrouter: 'bg-violet-500',
  nvidia: 'bg-green-600',
  gemini: 'bg-blue-500',
};

function maskForDisplay(p: MaskedProvider): string {
  return p.has_api_key ? '••••••••••••' : '—';
}

export default function AdminAIProviders() {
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

  const handleDelete = async (p: MaskedProvider) => {
    if (!confirm(`Delete provider "${p.name}" (${p.provider} / ${p.model_id})? This cannot be undone.`)) return;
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
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-16 text-sm text-slate-500">
        <Loader2 className="h-5 w-5 animate-spin" /> Loading AI providers…
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
            <Shield className="h-5 w-5 text-primary" /> AI Providers
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-1">
            System-wide model registry — admin only. Students cannot view or modify these settings.
          </p>
        </div>
        <Button onClick={openAdd} size="sm" className="gap-1.5">
          <Plus className="h-4 w-4" /> Add Provider
        </Button>
      </div>

      {error && (
        <div className="rounded-xl border border-red-200 dark:border-red-500/20 bg-red-50 dark:bg-red-500/10 px-4 py-3 text-xs font-medium text-red-700 dark:text-red-400">
          {error}
        </div>
      )}
      {success && (
        <div className="rounded-xl border border-emerald-200 dark:border-emerald-500/20 bg-emerald-50 dark:bg-emerald-500/10 px-4 py-3 text-xs font-medium text-emerald-700 dark:text-emerald-400">
          {success}
        </div>
      )}

      {/* List */}
      {providers.length === 0 ? (
        <Card className="dark:bg-slate-900 dark:border-slate-800">
          <CardContent className="py-12 text-center space-y-3">
            <Shield className="h-8 w-8 text-slate-300 dark:text-slate-600 mx-auto" />
            <p className="text-sm font-medium text-slate-600 dark:text-slate-300">No providers configured</p>
            <p className="text-xs text-slate-500 max-w-md mx-auto">
              Add your first provider to enable centralized model selection. Students will continue to use the current runtime until you activate a new configuration.
            </p>
            <Button onClick={openAdd} size="sm" variant="outline" className="mt-2 gap-1.5">
              <Plus className="h-4 w-4" /> Add Provider
            </Button>
          </CardContent>
        </Card>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {providers.map((p) => (
            <Card key={p.id} className="dark:bg-slate-900 dark:border-slate-800 overflow-hidden">
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className={`h-2.5 w-2.5 rounded-full ${PROVIDER_COLORS[p.provider]}`} aria-hidden />
                      <CardTitle className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">{p.name}</CardTitle>
                      <Badge variant={p.enabled ? 'success' : 'secondary'} className="text-[10px]">
                        {p.enabled ? 'Enabled' : 'Disabled'}
                      </Badge>
                    </div>
                    <CardDescription className="text-[11px] mt-1 flex items-center gap-1.5">
                      <span className="font-medium text-slate-700 dark:text-slate-300">{PROVIDER_LABELS[p.provider]}</span>
                      <span className="text-slate-400">•</span>
                      <span className="font-mono truncate">{p.model_id}</span>
                    </CardDescription>
                  </div>
                  <div className="flex items-center gap-1 shrink-0">
                    <Button variant="ghost" size="sm" className="h-7 w-7 p-0" onClick={() => openEdit(p)} aria-label="Edit">
                      <Pencil className="h-3.5 w-3.5" />
                    </Button>
                    <Button variant="ghost" size="sm" className="h-7 w-7 p-0 text-red-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10" onClick={() => handleDelete(p)} aria-label="Delete">
                      <Trash2 className="h-3.5 w-3.5" />
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-3 pt-0">
                <div className="flex items-center gap-2 text-xs">
                  <ExternalLink className="h-3 w-3 text-slate-400 shrink-0" />
                  <span className="font-mono text-[11px] text-slate-600 dark:text-slate-400 truncate" title={p.base_url}>
                    {p.base_url}
                  </span>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <EyeOff className="h-3 w-3 text-slate-400 shrink-0" />
                  <span className="font-mono text-[11px] tracking-widest text-slate-600 dark:text-slate-400">
                    API Key: {maskForDisplay(p)}
                  </span>
                  {p.has_api_key && <Badge variant="secondary" className="text-[9px]">set</Badge>}
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-slate-100 dark:border-slate-800">
                  <span className="text-[11px] font-medium text-slate-500">Enabled</span>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={p.enabled}
                    onClick={() => toggleEnabled(p)}
                    className={`relative inline-flex h-5 w-9 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary ${p.enabled ? 'bg-primary' : 'bg-slate-200 dark:bg-slate-700'}`}
                  >
                    <span className={`inline-block h-3.5 w-3.5 transform rounded-full bg-white transition-transform ${p.enabled ? 'translate-x-4' : 'translate-x-1'}`} />
                  </button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Form modal */}
      {showForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/40 backdrop-blur-sm" onClick={closeForm} aria-hidden />
          <Card className="relative w-full max-w-lg max-h-[90vh] overflow-auto dark:bg-slate-900 dark:border-slate-800">
            <CardHeader>
              <CardTitle className="text-base font-bold text-slate-900 dark:text-slate-100">
                {editing ? 'Edit Provider' : 'Add Provider'}
              </CardTitle>
              <CardDescription className="text-xs">
                {editing ? 'Update the system-wide provider configuration.' : 'Create a new system-wide provider configuration.'}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <form onSubmit={handleSubmit} className="space-y-4">
                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Provider *</label>
                  <Select
                    value={form.provider}
                    onChange={(e) => setForm({ ...form, provider: e.target.value as ProviderId })}
                  >
                    {PROVIDERS.map((id) => (
                      <option key={id} value={id}>
                        {PROVIDER_LABELS[id as ProviderId]}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Name *</label>
                  <Input
                    placeholder="R1 Main Model"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                    required
                    maxLength={100}
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Model ID *</label>
                  <Input
                    placeholder="google/gemma-4-26b-a4b-it:free"
                    value={form.model_id}
                    onChange={(e) => setForm({ ...form, model_id: e.target.value })}
                    required
                    maxLength={200}
                    className="font-mono text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">Base URL *</label>
                  <Input
                    placeholder="https://openrouter.ai/api/v1"
                    value={form.base_url}
                    onChange={(e) => setForm({ ...form, base_url: e.target.value })}
                    required
                    className="font-mono text-xs"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                    API Key {editing && form.api_key === '' ? <span className="font-normal text-slate-500">(leave blank to keep existing)</span> : null}
                  </label>
                  <Input
                    type="password"
                    placeholder={editing ? '•••••••••••• (unchanged)' : 'sk-...'}
                    value={form.api_key}
                    onChange={(e) => setForm({ ...form, api_key: e.target.value })}
                    className="font-mono text-xs"
                    autoComplete="off"
                  />
                  <p className="text-[10px] text-slate-500">Stored securely server-side. Never shown in plaintext.</p>
                </div>

                <label className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={form.enabled}
                    onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
                    className="h-4 w-4 rounded border-slate-300"
                  />
                  Enabled
                </label>

                {formError && (
                  <div className="rounded-xl border border-red-200 dark:border-red-500/20 bg-red-50 dark:bg-red-500/10 px-3 py-2 text-xs font-medium text-red-700 dark:text-red-400">
                    {formError}
                  </div>
                )}

                <div className="flex gap-2 justify-end pt-2">
                  <Button type="button" variant="ghost" size="sm" onClick={closeForm} disabled={submitting}>
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={submitting} className="gap-1.5">
                    {submitting && <Loader2 className="h-4 w-4 animate-spin" />}
                    {editing ? 'Save Changes' : 'Add Provider'}
                  </Button>
                </div>
              </form>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  );
}
