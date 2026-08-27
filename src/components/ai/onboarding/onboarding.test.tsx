// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { StepIndicator } from './StepIndicator';
import { GeminiExternalLink } from './GeminiExternalLink';
import { ApiKeyInput } from './ApiKeyInput';
import { GEMINI_API_KEYS_URL } from '@/lib/ai/gemini';

afterEach(cleanup);

const STEPS = ['Open Gemini', 'Verify account', 'Create API key', 'Connect'];

describe('StepIndicator', () => {
  it('renders all 4 step labels', () => {
    render(<StepIndicator steps={STEPS} current={0} />);
    for (const label of STEPS) {
      expect(screen.getByText(new RegExp(`^\\d+\\. ${label}$`))).toBeTruthy();
    }
  });

  it('marks the current step with aria-current="step"', () => {
    const { rerender } = render(<StepIndicator steps={STEPS} current={0} />);
    expect(screen.getByText(/^1\. Open Gemini$/).getAttribute('aria-current')).toBe('step');
    rerender(<StepIndicator steps={STEPS} current={2} />);
    expect(screen.getByText(/^3\. Create API key$/).getAttribute('aria-current')).toBe('step');
    expect(screen.getByText(/^1\. Open Gemini$/).getAttribute('aria-current')).toBeNull();
  });

  it('announces the current step to screen readers', () => {
    render(<StepIndicator steps={STEPS} current={1} />);
    expect(document.querySelector('.sr-only')?.textContent).toContain('Step 2 of 4: Verify account');
  });
});

describe('GeminiExternalLink', () => {
  it('opens the exact Gemini URL in a new tab with noopener+noreferrer', () => {
    render(
      <GeminiExternalLink>
        <span>Open Gemini API Keys</span>
      </GeminiExternalLink>,
    );
    const link = screen.getByRole('link', { name: 'Open Gemini API Keys' });
    expect(link.getAttribute('href')).toBe(GEMINI_API_KEYS_URL);
    expect(link.getAttribute('href')).toBe('https://aistudio.google.com/app/apikey');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(link.getAttribute('rel')).toContain('noreferrer');
  });
});

describe('ApiKeyInput', () => {
  it('masks the key by default (password type)', () => {
    render(<ApiKeyInput value="sk-or-v1-secret" onChange={() => {}} />);
    expect(screen.getByLabelText('Gemini API Key').getAttribute('type')).toBe('password');
  });

  it('toggles visibility with the show/hide button and proper aria-labels', () => {
    render(<ApiKeyInput value="sk-or-v1-secret" onChange={() => {}} />);
    const toggle = screen.getByRole('button', { name: 'Show API key' });
    expect(toggle).toBeTruthy();
    fireEvent.click(toggle);
    expect(screen.getByLabelText('Gemini API Key').getAttribute('type')).toBe('text');
    expect(screen.getByRole('button', { name: 'Hide API key' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hide API key' }));
    expect(screen.getByLabelText('Gemini API Key').getAttribute('type')).toBe('password');
  });
});

describe('ApiKeyInput — never persists the key', () => {
  it('does not touch localStorage or sessionStorage', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    render(<ApiKeyInput value="sk-or-v1-secret" onChange={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show API key' }));
    expect(setItem).not.toHaveBeenCalled();
    setItem.mockRestore();
  });
});