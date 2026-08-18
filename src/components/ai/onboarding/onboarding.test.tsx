// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { StepIndicator } from './StepIndicator';
import { NvidiaExternalLink } from './NvidiaExternalLink';
import { ApiKeyInput } from './ApiKeyInput';
import { OnboardingImage } from './OnboardingImage';
import { NVIDIA_API_KEYS_URL } from '@/lib/ai/nvidia-framework';

afterEach(cleanup);

const STEPS = ['Open NVIDIA', 'Verify account', 'Create API key', 'Connect'];

describe('StepIndicator', () => {
  it('renders all 4 step labels', () => {
    render(<StepIndicator steps={STEPS} current={0} />);
    for (const label of STEPS) {
      expect(screen.getByText(new RegExp(`^\\d+\\. ${label}$`))).toBeTruthy();
    }
  });

  it('marks the current step with aria-current="step"', () => {
    const { rerender } = render(<StepIndicator steps={STEPS} current={0} />);
    expect(screen.getByText(/^1\. Open NVIDIA$/).getAttribute('aria-current')).toBe('step');
    rerender(<StepIndicator steps={STEPS} current={2} />);
    expect(screen.getByText(/^3\. Create API key$/).getAttribute('aria-current')).toBe('step');
    expect(screen.getByText(/^1\. Open NVIDIA$/).getAttribute('aria-current')).toBeNull();
  });

  it('announces the current step to screen readers', () => {
    render(<StepIndicator steps={STEPS} current={1} />);
    expect(document.querySelector('.sr-only')?.textContent).toContain('Step 2 of 4: Verify account');
  });
});

describe('NvidiaExternalLink', () => {
  it('opens the exact NVIDIA URL in a new tab with noopener+noreferrer', () => {
    render(
      <NvidiaExternalLink>
        <span>Open NVIDIA API Keys</span>
      </NvidiaExternalLink>,
    );
    const link = screen.getByRole('link', { name: 'Open NVIDIA API Keys' });
    expect(link.getAttribute('href')).toBe(NVIDIA_API_KEYS_URL);
    expect(link.getAttribute('href')).toBe('https://build.nvidia.com/settings/api-keys');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener');
    expect(link.getAttribute('rel')).toContain('noreferrer');
  });
});

describe('ApiKeyInput', () => {
  it('masks the key by default (password type)', () => {
    render(<ApiKeyInput value="nvapi-secret" onChange={() => {}} />);
    expect(screen.getByLabelText('NVIDIA API Key').getAttribute('type')).toBe('password');
  });

  it('toggles visibility with the show/hide button and proper aria-labels', () => {
    render(<ApiKeyInput value="nvapi-secret" onChange={() => {}} />);
    const toggle = screen.getByRole('button', { name: 'Show API key' });
    expect(toggle).toBeTruthy();
    fireEvent.click(toggle);
    expect(screen.getByLabelText('NVIDIA API Key').getAttribute('type')).toBe('text');
    expect(screen.getByRole('button', { name: 'Hide API key' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Hide API key' }));
    expect(screen.getByLabelText('NVIDIA API Key').getAttribute('type')).toBe('password');
  });
});

describe('OnboardingImage', () => {
  it('renders the asset with alt text and lazy loading', () => {
    render(<OnboardingImage src="/1.png" alt="step one visual" />);
    const img = screen.getByRole('img', { name: 'step one visual' });
    expect(img.getAttribute('src')).toBe('/1.png');
    expect(img.getAttribute('loading')).toBe('lazy');
  });

  it('falls back gracefully when the asset fails to load', () => {
    render(<OnboardingImage src="/missing.png" alt="broken visual" />);
    const img = screen.getByRole('img', { name: 'broken visual' });
    fireEvent.error(img);
    expect(screen.getByText('Visual unavailable')).toBeTruthy();
  });

  it('does not cause layout shift (fixed aspect wrapper)', () => {
    const { container } = render(<OnboardingImage src="/1.png" alt="a" />);
    expect(container.querySelector('.aspect-video')).toBeTruthy();
  });
});

describe('ApiKeyInput — never persists the key', () => {
  it('does not touch localStorage or sessionStorage', () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    render(<ApiKeyInput value="nvapi-secret" onChange={() => {}} />);
    fireEvent.click(screen.getByRole('button', { name: 'Show API key' }));
    expect(setItem).not.toHaveBeenCalled();
    setItem.mockRestore();
  });
});