// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { Select } from './select';

afterEach(() => {
  cleanup();
});

describe('Select (modern portalled dropdown)', () => {
  it('supports controlled selection, keyboard navigation, and size="xs"', () => {
    const onChange = vi.fn();
    render(
      <Select size="xs" value="newest" onChange={onChange} aria-label="Sort order" data-testid="sort-select">
        <option value="newest">Newest</option>
        <option value="popular">Most viewed</option>
      </Select>,
    );

    const wrapper = screen.getByTestId('sort-select');
    expect(wrapper.className).toContain('h-7');

    const trigger = screen.getByRole('combobox', { name: 'Sort order' });
    fireEvent.click(trigger);

    const listbox = screen.getByRole('listbox');
    expect(listbox.className).toContain('z-[70]');

    fireEvent.keyDown(trigger, { key: 'ArrowDown' });
    fireEvent.keyDown(trigger, { key: 'Enter' });

    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange.mock.calls[0]?.[0]?.target?.value).toBe('popular');
  });

  it('renders a hidden input when name + defaultValue are set so FormData reads selected values', () => {
    let submitted: Record<string, FormDataEntryValue> = {};
    render(
      <form
        onSubmit={(e) => {
          e.preventDefault();
          submitted = Object.fromEntries(new FormData(e.currentTarget).entries());
        }}
      >
        <Select name="waveform" defaultValue="dc" aria-label="Transient waveform">
          <option value="dc">Constant DC</option>
          <option value="sine">Sine</option>
          <option value="pulse">Pulse</option>
        </Select>
        <button type="submit">Apply</button>
      </form>,
    );

    fireEvent.click(screen.getByRole('combobox', { name: 'Transient waveform' }));
    fireEvent.click(screen.getByRole('option', { name: 'Sine' }));
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));

    expect(submitted).toEqual({ waveform: 'sine' });
  });
});
