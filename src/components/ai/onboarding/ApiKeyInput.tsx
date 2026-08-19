'use client';

import { useState } from 'react';
import { Eye, EyeOff } from 'lucide-react';
import { Input } from '@/components/ui/input';

interface ApiKeyInputProps {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  placeholder?: string;
}

/**
 * Masked OpenRouter API-key input with a show/hide toggle. The key lives only
 * in component state — never persisted to localStorage/sessionStorage, never
 * included in URLs, never logged.
 */
export function ApiKeyInput({ value, onChange, disabled, placeholder }: ApiKeyInputProps) {
  const [hidden, setHidden] = useState(true);

  return (
    <div className="relative">
      <Input
        type={hidden ? 'password' : 'text'}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        disabled={disabled}
        placeholder={placeholder ?? 'Paste your OpenRouter API key'}
        autoComplete="off"
        spellCheck={false}
        className="h-11 pr-12 font-mono text-sm"
        aria-label="OpenRouter API Key"
      />
      <button
        type="button"
        onClick={() => setHidden((h) => !h)}
        disabled={disabled}
        aria-label={hidden ? 'Show API key' : 'Hide API key'}
        className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 dark:hover:text-slate-300 disabled:opacity-40"
      >
        {hidden ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />}
      </button>
    </div>
  );
}