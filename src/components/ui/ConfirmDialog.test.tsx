// @vitest-environment jsdom
// ─── In-app confirmation dialog ─────────────────────────────────────────────
// R1 replaced every browser-native confirm() in destructive flows with this
// dialog. It must be locale-aware, keyboard-safe (focus starts on the SAFE
// action so Enter can never destroy anything by accident), cancellable, and it
// must run the action only on an explicit confirm.
import { describe, expect, it, vi, beforeEach } from 'vitest';
import React from 'react';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { ConfirmDialog } from './ConfirmDialog';

// vitest runs without `globals: true`, so Testing Library's automatic
// afterEach cleanup is not registered — unmount explicitly between cases.
beforeEach(() => cleanup());

const noop = () => {};

describe('ConfirmDialog', () => {
  it('renders nothing while closed', () => {
    render(<ConfirmDialog open={false} title="Delete" message="Are you sure?" onConfirm={noop} onCancel={noop} />);
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('is an accessible modal with the localized title', () => {
    render(<ConfirmDialog open title="حذف الدرس" message="سيتم حذف المحتوى" onConfirm={noop} onCancel={noop} />);
    const dialog = screen.getByRole('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(dialog.getAttribute('aria-label')).toBe('حذف الدرس');
    expect(screen.getByText('سيتم حذف المحتوى')).toBeTruthy();
  });

  it('focuses the cancel action first so Enter cannot destroy by accident', () => {
    render(<ConfirmDialog open title="Delete" message="Gone forever" onConfirm={noop} onCancel={noop} />);
    expect(document.activeElement?.textContent).toBe('Cancel');
  });

  it('runs the action only when confirmed', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    render(<ConfirmDialog open title="Delete" message="Gone" confirmLabel="Delete" onConfirm={onConfirm} onCancel={onCancel} />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(onConfirm).toHaveBeenCalledTimes(1);
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('cancels on Escape and on a backdrop click, never confirming', () => {
    const onConfirm = vi.fn();
    const onCancel = vi.fn();
    const { container } = render(
      <ConfirmDialog open title="Delete" message="Gone" onConfirm={onConfirm} onCancel={onCancel} />,
    );
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(onCancel).toHaveBeenCalledTimes(1);
    fireEvent.click(container.firstChild as Element);
    expect(onCancel).toHaveBeenCalledTimes(2);
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it('never calls the browser-native confirm', () => {
    const spy = vi.spyOn(window, 'confirm');
    render(<ConfirmDialog open title="Delete lesson" message="Gone" confirmLabel="Delete" onConfirm={noop} onCancel={noop} />);
    fireEvent.click(screen.getByRole('button', { name: 'Delete' }));
    expect(spy).not.toHaveBeenCalled();
    spy.mockRestore();
  });
});
