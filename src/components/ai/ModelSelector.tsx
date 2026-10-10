'use client';

// ─── ModelSelector — the ONE model picker shared by every AI surface ────────
// Two modes:
//   • Bound:     pass { state, loading, saving, select } from useModelSelection
//                (the hook also exposes selection.modelId for request bodies).
//   • External:  pass { options, value, onChange } for a closed catalog that is
//                not persisted per feature (Work Mode's Zen list).
//
// Rendering rules: loading → skeleton; nothing configured → a link into
// Settings > AI; exactly one option → a static label (no fake affordance);
// several → the shared Select. Only models the account can actually run ever
// appear (the server never returns anything else).

import Link from 'next/link';
import { Select } from '@/components/ui/select';
import { useI18n } from '@/lib/i18n/provider';
import { cn } from '@/lib/utils';
import type {
  ModelSelectionOption,
  ModelSelectionState,
} from '@/lib/ai/model-selection';

export interface ModelSelectorExternalOption {
  key: string;
  label: string;
}

type CommonProps = {
  className?: string;
  size?: 'sm' | 'default';
  disabled?: boolean;
  id?: string;
  'aria-label'?: string;
  title?: string;
};

export type ModelSelectorProps = CommonProps &
  (
    | {
        /** State from useModelSelection — persisted per-feature mode. */
        state: ModelSelectionState | null;
        loading?: boolean;
        saving?: boolean;
        select: (optionKey: string | null) => void | Promise<void>;
        options?: never;
        value?: never;
        onChange?: never;
      }
    | {
        /** Closed catalog (not persisted) — controlled externally. */
        options: ModelSelectorExternalOption[];
        value: string | null;
        onChange: (optionKey: string) => void;
        state?: never;
        loading?: never;
        saving?: never;
        select?: never;
      }
  );

/** "provider · model" unless the provider is already part of the model id. */
function optionDisplayLabel(option: ModelSelectionOption): string {
  const provider = option.providerLabel?.trim();
  if (!provider) return option.modelId;
  return option.modelId.toLowerCase().includes(provider.toLowerCase())
    ? option.modelId
    : `${provider} · ${option.modelId}`;
}

export function ModelSelector({
  className,
  size = 'sm',
  disabled,
  id,
  'aria-label': ariaLabel,
  title,
  ...mode
}: ModelSelectorProps) {
  const { t } = useI18n();
  const label = ariaLabel ?? t('modelSelector.label');

  // ── External (closed catalog) mode ────────────────────────────────────────
  if (mode.state === undefined) {
    const { options, value, onChange } = mode as {
      options: ModelSelectorExternalOption[];
      value: string | null;
      onChange: (optionKey: string) => void;
    };
    if (options.length === 0) {
      return (
        <span className={cn('text-xs text-slate-500 dark:text-slate-400', className)}>
          {t('modelSelector.empty')}
        </span>
      );
    }
    if (options.length === 1) {
      return (
        <span
          className={cn(
            'inline-flex h-8 max-w-full items-center truncate text-xs text-slate-600 dark:text-slate-300',
            className,
          )}
          title={options[0].label}
        >
          {options[0].label}
        </span>
      );
    }
    return (
      <Select
        className={className}
        size={size}
        value={value ?? ''}
        disabled={disabled}
        id={id}
        title={title}
        aria-label={label}
        data-testid="model-selector"
        onChange={(e) => onChange(e.target.value)}
      >
        {options.map((option) => (
          <option key={option.key} value={option.key}>
            {option.label}
          </option>
        ))}
      </Select>
    );
  }

  // ── Bound (persisted per-feature) mode ────────────────────────────────────
  const { state, loading, saving, select } = mode as {
    state: ModelSelectionState | null;
    loading?: boolean;
    saving?: boolean;
    select: (optionKey: string | null) => void | Promise<void>;
  };

  if (loading && !state) {
    return (
      <span role="status" aria-label={t('modelSelector.loading')}>
        <span
          aria-hidden="true"
          className={cn(
            'block h-8 w-40 animate-pulse rounded-lg bg-slate-100 dark:bg-slate-800',
            className,
          )}
        />
      </span>
    );
  }

  // Defensive: a malformed state must degrade to the configure link, never crash.
  const options = Array.isArray(state?.options) ? state.options : [];

  if (options.length === 0) {
    return (
      <Link
        href="/settings#ai"
        className={cn(
          'inline-flex h-8 items-center rounded-lg border border-dashed border-slate-300 px-3 text-xs text-slate-500 transition-colors hover:border-primary/50 hover:text-primary dark:border-slate-600 dark:text-slate-400 dark:hover:text-primary',
          className,
        )}
        data-testid="model-selector-empty"
      >
        {t('modelSelector.configure')}
      </Link>
    );
  }

  if (options.length === 1) {
    const only = options[0];
    return (
      <span
        className={cn(
          'inline-flex h-8 max-w-full items-center truncate text-xs text-slate-600 dark:text-slate-300',
          className,
        )}
        title={only.modelId}
        data-testid="model-selector-static"
      >
        {optionDisplayLabel(only)}
      </span>
    );
  }

  // After the guard above, options is non-empty → state is present.
  const selectedKey = state?.selection?.optionKey ?? '';
  return (
    <Select
      className={className}
      size={size}
      value={selectedKey}
      disabled={disabled || saving}
      id={id}
      title={title}
      aria-label={label}
      data-testid="model-selector"
      onChange={(e) => void select(e.target.value)}
    >
      {options.map((option) => (
        <option key={option.key} value={option.key} title={option.modelId}>
          {optionDisplayLabel(option)}
        </option>
      ))}
    </Select>
  );
}

ModelSelector.displayName = 'ModelSelector';
