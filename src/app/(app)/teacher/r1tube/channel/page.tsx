// ─── R1Tube Studio — Channel customization ──────────────────────────────────
// The creator's public identity: tagline, banner, up to six https links and
// the global comments switch. The banner goes through its own multipart
// endpoint (server derives the object key from the user id); everything else
// saves as one JSON document through PUT. The preview mirrors what the public
// channel header shows, without pretending to be pixel-perfect.

'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { ExternalLink, ImageUp, Loader2, Plus, Save, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { StudioHeader } from '@/components/r1tube/studio/StudioShell';
import { R1Loading, R1Error } from '@/components/r1/R1';
import { useI18n } from '@/lib/i18n/provider';
import { iconTapTarget } from '@/lib/touch-targets';
import type { ChannelSettings } from '@/lib/r1tube/types';

interface LinkRow {
  label: string;
  url: string;
}

export default function StudioChannelPage() {
  const { t } = useI18n();

  const [settings, setSettings] = useState<ChannelSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [tagline, setTagline] = useState('');
  const [links, setLinks] = useState<LinkRow[]>([]);
  const [allowComments, setAllowComments] = useState(true);
  const [dirty, setDirty] = useState(false);

  const [saving, setSaving] = useState(false);
  const [saveError, setSaveError] = useState('');
  const [savedNote, setSavedNote] = useState(false);

  const [bannerUploading, setBannerUploading] = useState(false);
  const [bannerError, setBannerError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/r1tube/studio/channel', { credentials: 'same-origin' });
      if (!res.ok) throw new Error('load_failed');
      const data = await res.json();
      const s: ChannelSettings = data.settings;
      setSettings(s);
      setTagline(s.tagline ?? '');
      setLinks((s.links ?? []).map((l) => ({ label: l.label, url: l.url })));
      setAllowComments(s.allowComments !== false);
      setDirty(false);
    } catch {
      setError(t('r1studio.error'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const touch = () => {
    setDirty(true);
    setSavedNote(false);
  };

  const updateLink = (index: number, patch: Partial<LinkRow>) => {
    setLinks((prev) => prev.map((l, i) => (i === index ? { ...l, ...patch } : l)));
    touch();
  };

  const save = async () => {
    if (saving) return;
    setSaving(true);
    setSaveError('');
    setSavedNote(false);
    try {
      const res = await fetch('/api/r1tube/studio/channel', {
        method: 'PUT',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          tagline,
          links: links.filter((l) => l.label.trim() && l.url.trim()),
          allowComments,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setSaveError(
          Array.isArray(body.details) && body.details.length ? String(body.details[0]) : t('r1studio.error')
        );
        return;
      }
      setSettings(body.settings);
      setDirty(false);
      setSavedNote(true);
    } catch {
      setSaveError(t('r1studio.error'));
    } finally {
      setSaving(false);
    }
  };

  const uploadBanner = async (file: File | null) => {
    if (!file || bannerUploading) return;
    setBannerError('');
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setBannerError(t('r1studio.channel.bannerHint'));
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setBannerError(t('r1studio.upload.tooLarge'));
      return;
    }
    setBannerUploading(true);
    try {
      const form = new FormData();
      form.set('banner', file);
      const res = await fetch('/api/r1tube/studio/channel', {
        method: 'POST',
        credentials: 'same-origin',
        body: form,
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setBannerError(
          body.error && typeof body.error === 'string' ? t('r1studio.error') : t('r1studio.error')
        );
        return;
      }
      setSettings((s) => (s ? { ...s, bannerUrl: body.bannerUrl ?? s.bannerUrl } : s));
      setSavedNote(true);
    } catch {
      setBannerError(t('r1studio.error'));
    } finally {
      setBannerUploading(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-5">
        <StudioHeader title={t('r1studio.nav.customization')} />
        <R1Loading label={t('r1studio.loading')} rows={5} />
      </div>
    );
  }

  if (error || !settings) {
    return (
      <div className="space-y-5">
        <StudioHeader title={t('r1studio.nav.customization')} />
        <R1Error message={error || t('r1studio.error')} onRetry={() => void load()} />
      </div>
    );
  }

  return (
    <div className="space-y-6 pb-12">
      <StudioHeader
        title={t('r1studio.nav.customization')}
        description={t('r1studio.channel.lede')}
        actions={
          <Link href="/r1tube">
            <Button size="sm" variant="secondary" className="gap-1.5">
              <ExternalLink className="h-3.5 w-3.5" aria-hidden />
              {t('r1studio.content.watch')}
            </Button>
          </Link>
        }
      />

      {/* Identity + banner */}
      <section className="space-y-3 rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-5 shadow-[var(--shadow-low)]">
        <h2 className="text-[13px] font-semibold uppercase tracking-[0.1em] text-[var(--color-text-secondary)]">
          {t('r1studio.channel.identity')}
        </h2>

        <div className="rounded-[var(--radius-element,8px)] border border-[var(--color-border)] bg-[var(--color-background-surface)]">
          {settings.bannerUrl ? (
            // Signed URL minted server-side; it expires, and the page shows the
            // empty state again after that rather than a broken image.
            // Plain <img> on purpose: next/image would cache a short-lived
            // signed URL under its own key and re-serve it after expiry.
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={settings.bannerUrl}
              alt=""
              className="h-28 w-full object-cover"
              onError={(e) => {
                (e.currentTarget as HTMLImageElement).style.display = 'none';
              }}
            />
          ) : (
            <div className="flex h-28 items-center justify-center text-[12px] text-[var(--color-text-disabled)]">
              {t('r1studio.channel.banner')}
            </div>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-3">
          {/* A <label> is outside the global 44px mobile rule, so the banner-upload
              entry point needs its own minimum height or it is a ~30px target. */}
          <label className="inline-flex min-h-[44px] cursor-pointer items-center gap-1.5 rounded-[var(--radius-element,6px)] border border-[var(--color-border-control)] px-3 py-2 text-[12px] font-medium text-[var(--color-text-primary)] transition-colors hover:border-[var(--color-border-emphasized)] md:min-h-0 md:py-1.5">
            {bannerUploading ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden />
            ) : (
              <ImageUp className="h-3.5 w-3.5" aria-hidden />
            )}
            {bannerUploading ? t('r1studio.channel.bannerUploading') : t('r1studio.channel.bannerChoose')}
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              disabled={bannerUploading}
              onChange={(e) => void uploadBanner(e.target.files?.[0] ?? null)}
            />
          </label>
          <span className="text-[11px] text-[var(--color-text-disabled)]">{t('r1studio.channel.bannerHint')}</span>
        </div>
        {bannerError && (
          <p className="text-xs text-[var(--color-error)]" role="alert">
            {bannerError}
          </p>
        )}

        <label className="block">
          <span className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">{t('r1studio.channel.tagline')}</span>
          <Input
            value={tagline}
            maxLength={160}
            onChange={(e) => {
              setTagline(e.target.value);
              touch();
            }}
            className="h-10"
          />
          <span className="mt-1 block text-[11px] text-[var(--color-text-disabled)]">{t('r1studio.channel.taglineHint')}</span>
        </label>
      </section>

      {/* Links */}
      <section className="space-y-3 rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-5 shadow-[var(--shadow-low)]">
        <div className="flex items-center justify-between">
          <h2 className="text-[13px] font-semibold uppercase tracking-[0.1em] text-[var(--color-text-secondary)]">
            {t('r1studio.channel.links')}
          </h2>
          <Button
            size="sm"
            variant="secondary"
            disabled={links.length >= 6}
            onClick={() => {
              setLinks((prev) => [...prev, { label: '', url: '' }]);
              touch();
            }}
            className="gap-1.5"
          >
            <Plus className="h-3.5 w-3.5" aria-hidden />
            {t('r1studio.channel.addLink')}
          </Button>
        </div>
        <p className="text-[11px] text-[var(--color-text-disabled)]">{t('r1studio.channel.linksHint')}</p>

        {links.length === 0 ? (
          <p className="text-[13px] text-[var(--color-text-disabled)]">—</p>
        ) : (
          <ul className="space-y-2">
            {links.map((l, i) => (
              <li key={i} className="flex flex-wrap gap-2">
                <Input
                  value={l.label}
                  maxLength={40}
                  placeholder={t('r1studio.channel.linkLabel')}
                  aria-label={t('r1studio.channel.linkLabel')}
                  onChange={(e) => updateLink(i, { label: e.target.value })}
                  className="h-9 w-full sm:w-40"
                />
                <Input
                  value={l.url}
                  maxLength={300}
                  placeholder="https://…"
                  aria-label={t('r1studio.channel.linkUrl')}
                  onChange={(e) => updateLink(i, { url: e.target.value })}
                  className="h-9 min-w-0 flex-1"
                  dir="ltr"
                />
                <button
                  onClick={() => {
                    setLinks((prev) => prev.filter((_, idx) => idx !== i));
                    touch();
                  }}
                  aria-label={t('r1studio.channel.removeLink')}
                  className={iconTapTarget('shrink-0 rounded p-2 text-[var(--color-text-disabled)] transition-colors hover:bg-[var(--color-error-muted)] hover:text-[var(--color-error)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]')}
                >
                  <Trash2 className="h-4 w-4" aria-hidden />
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      {/* Comments switch */}
      <section className="space-y-3 rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-5 shadow-[var(--shadow-low)]">
        <h2 className="text-[13px] font-semibold uppercase tracking-[0.1em] text-[var(--color-text-secondary)]">
          {t('r1studio.channel.comments')}
        </h2>
        <p className="text-[11px] text-[var(--color-text-disabled)]">{t('r1studio.channel.commentsHint')}</p>
        {/* The whole row is the tap target: a bare 20px checkbox (globals.css pins
            checkboxes to 1.25rem) would make the comments kill-switch a 20px
            band. */}
        <label className="flex min-h-[44px] cursor-pointer items-center gap-3 py-1.5">
          <input
            type="checkbox"
            checked={allowComments}
            onChange={(e) => {
              setAllowComments(e.target.checked);
              touch();
            }}
            className="h-5 w-5 accent-[var(--color-accent)]"
          />
          <span className="text-[13px] font-medium text-[var(--color-text-primary)]">
            {allowComments ? t('r1studio.channel.commentsOn') : t('r1studio.channel.commentsOff')}
          </span>
        </label>
      </section>

      {/* Preview */}
      <section className="rounded-[var(--radius-container,12px)] border border-dashed border-[var(--color-border-control)] p-5">
        <h2 className="mb-3 text-[13px] font-semibold uppercase tracking-[0.1em] text-[var(--color-text-secondary)]">
          {t('r1studio.channel.preview')}
        </h2>
        <div className="space-y-2">
          {settings.bannerUrl && (
            // Same signed-URL reasoning as the banner above.
            // eslint-disable-next-line @next/next/no-img-element
            <img src={settings.bannerUrl} alt="" className="h-20 w-full rounded-[var(--radius-element,6px)] object-cover" />
          )}
          {tagline && <p className="text-[14px] font-semibold text-[var(--color-text-primary)]">{tagline}</p>}
          <ul className="flex flex-wrap gap-3">
            {links
              .filter((l) => l.label && l.url)
              .map((l, i) => (
                <li key={i} className="text-[12px] text-[var(--color-accent)]">
                  {l.label}
                </li>
              ))}
          </ul>
        </div>
      </section>

      {saveError && (
        <p className="text-xs text-[var(--color-error)]" role="alert">
          {saveError}
        </p>
      )}
      {savedNote && (
        <p className="text-xs text-[var(--color-success)]" role="status">
          {t('r1studio.channel.saved')}
        </p>
      )}

      <div className="flex justify-end">
        <Button onClick={() => void save()} disabled={saving || !dirty} className="gap-1.5">
          {saving ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Save className="h-4 w-4" aria-hidden />}
          {saving ? t('r1studio.form.saving') : t('r1studio.save')}
        </Button>
      </div>
    </div>
  );
}
