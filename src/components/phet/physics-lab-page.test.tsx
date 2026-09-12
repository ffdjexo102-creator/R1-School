// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, waitFor, fireEvent } from '@testing-library/react';
import React from 'react';
import { PhysicsLabPage } from './PhysicsLabPage';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('Simulation Library page renders the full catalog', () => {
  it('renders the library header and 167 stats', async () => {
    render(<PhysicsLabPage />);
    await waitFor(() => {
      expect(screen.getByText('Simulation Library')).toBeTruthy();
      expect(document.body.textContent).toContain('167');
      expect(document.body.textContent).toContain('verified');
      expect(document.body.textContent).toMatch(/167.*(SIMULATIONS|Interactive|builds)/i);
    });
  });

  it('renders the 5 discipline filters', async () => {
    render(<PhysicsLabPage />);
    await waitFor(() => {
      const text = document.body.textContent || '';
      expect(text).toContain('Physics');
      expect(text).toContain('Chemistry');
      expect(text).toContain('Biology');
      expect(text).toContain('Earth & Space');
      expect(text).toContain('Mathematics');
    });
  });

  it('renders at least one simulation card', async () => {
    render(<PhysicsLabPage />);
    await waitFor(() => {
      const text = document.body.textContent || '';
      expect(text).toMatch(/Area Builder|Acid-Base Solutions|Open Lab/);
    });
  });

  it('renders the PhET foundation footer', async () => {
    render(<PhysicsLabPage />);
    await waitFor(() => {
      const text = document.body.textContent || '';
      expect(text).toMatch(/PhET/i);
      expect(text).toMatch(/University of Colorado Boulder/i);
    });
  });

  it('supports search filtering', async () => {
    render(<PhysicsLabPage />);
    await waitFor(() => {
      // First page alphabetically contains Area Builder / Acid-Base Solutions (167 total, paginated 24)
      expect(document.body.textContent).toMatch(/Area Builder|Acid-Base Solutions/);
    });
    const input = document.querySelector('input[placeholder*="Search"], input[type="text"]') as HTMLInputElement | null;
    expect(input).toBeTruthy();
    if (input) {
      fireEvent.change(input, { target: { value: 'pendulum' } });
    }
    await waitFor(() => {
      const text = document.body.textContent || '';
      expect(text).toContain('Pendulum Lab');
    });
  });

  it('shows R1 Lab expansion and PhET vs R1 attribution', async () => {
    render(<PhysicsLabPage />);
    await waitFor(() => {
      const text = document.body.textContent || '';
      expect(text).toMatch(/LABORATORY CATALOG|R1 Lab|Simulation Library/);
      expect(text).toContain('PhET');
      expect(text).toMatch(/R1/);
      expect(text).toMatch(/ORIGINAL/i);
    });
  });
});
