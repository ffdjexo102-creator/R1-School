// @vitest-environment jsdom
import React, { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Menu, MenuDivider, MenuItem, MenuLabel } from './menu';
import { LanguageMenu } from '@/components/layout/LanguageMenu';
import { I18nProvider } from '@/lib/i18n/provider';
import type { Locale } from '@/lib/i18n/config';

afterEach(() => {
  cleanup();
  document.documentElement.removeAttribute('dir');
  document.documentElement.removeAttribute('lang');
});

function Harness({ initial = 'en' }: { initial?: Locale }) {
  const [open, setOpen] = useState(false);
  return (
    <I18nProvider initialLocale={initial}>
      <Menu
        label="Test menu"
        open={open}
        onOpenChange={setOpen}
        trigger={<span>open</span>}
      >
        {(close) => (
          <>
            <MenuLabel>Section</MenuLabel>
            <MenuItem label="First" onSelect={() => {}} />
            <MenuItem label="Second" onSelect={() => close()} />
            <MenuDivider />
            <MenuItem label="Disabled" disabled onSelect={() => {}} />
          </>
        )}
      </Menu>
    </I18nProvider>
  );
}

const trigger = () => screen.getByRole('button', { name: 'Test menu' });

describe('Menu primitive', () => {
  it('exposes the ARIA contract on the trigger', () => {
    render(<Harness />);
    expect(trigger().getAttribute('aria-haspopup')).toBe('menu');
    expect(trigger().getAttribute('aria-expanded')).toBe('false');
  });

  it('opens a real role="menu" and links it with aria-controls', async () => {
    render(<Harness />);
    fireEvent.click(trigger());
    const menu = await screen.findByRole('menu', { name: 'Test menu' });
    expect(trigger().getAttribute('aria-expanded')).toBe('true');
    expect(trigger().getAttribute('aria-controls')).toBe(menu.id);
  });

  it('portals the panel to the body so no ancestor can clip it', async () => {
    render(<Harness />);
    fireEvent.click(trigger());
    const menu = await screen.findByRole('menu');
    // The trigger lives inside the render container; the panel must not.
    expect(menu.parentElement).toBe(document.body);
  });

  it('renders items with role="menuitem" and skips disabled ones when focusing', async () => {
    render(<Harness />);
    fireEvent.click(trigger());
    const items = await screen.findAllByRole('menuitem');
    expect(items).toHaveLength(3);
    await waitFor(() => expect(document.activeElement).toBe(items[0]));
  });

  it('moves focus with the arrow keys and skips disabled items', async () => {
    render(<Harness />);
    fireEvent.click(trigger());
    const items = await screen.findAllByRole('menuitem');
    const menu = screen.getByRole('menu');
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[1]);
    // ArrowDown from the last enabled item wraps to the first, never landing
    // on the disabled row.
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(items[0]);
    fireEvent.keyDown(menu, { key: 'End' });
    expect(document.activeElement).toBe(items[1]);
    fireEvent.keyDown(menu, { key: 'Home' });
    expect(document.activeElement).toBe(items[0]);
  });

  it('closes on Escape and returns focus to the trigger', async () => {
    render(<Harness />);
    fireEvent.click(trigger());
    await screen.findByRole('menu');
    fireEvent.keyDown(document, { key: 'Escape' });
    await new Promise((r) => setTimeout(r, 60));
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
    await waitFor(() => expect(document.activeElement).toBe(trigger()));
  });

  it('closes when pressing outside', async () => {
    render(<Harness />);
    fireEvent.click(trigger());
    await screen.findByRole('menu');
    fireEvent.pointerDown(document.body);
    await waitFor(() => expect(screen.queryByRole('menu')).toBeNull());
  });

  it('stays open when pressing inside', async () => {
    render(<Harness />);
    fireEvent.click(trigger());
    const menu = await screen.findByRole('menu');
    fireEvent.pointerDown(menu);
    expect(screen.queryByRole('menu')).not.toBeNull();
  });
});

describe('LanguageMenu', () => {
  const withMenu = (locale: Locale) => (
    <I18nProvider initialLocale={locale}>
      <LanguageMenu />
    </I18nProvider>
  );

  it('lists all three locales by their own name', async () => {
    render(withMenu('en'));
    fireEvent.click(screen.getByRole('button', { name: 'Choose a language' }));
    const menu = await screen.findByRole('menu');
    expect(menu.textContent).toContain('English');
    expect(menu.textContent).toContain('Français');
    expect(menu.textContent).toContain('العربية');
  });

  it('renders in the active locale', async () => {
    render(withMenu('fr'));
    fireEvent.click(screen.getByRole('button', { name: 'Choisir une langue' }));
    const menu = await screen.findByRole('menu');
    expect(menu.textContent).toContain('Langue');
  });

  it('sets the document direction immediately on switch', async () => {
    render(withMenu('en'));
    fireEvent.click(screen.getByRole('button', { name: 'Choose a language' }));
    fireEvent.click(await screen.findByText('العربية'));
    await waitFor(() => expect(document.documentElement.getAttribute('dir')).toBe('rtl'));
    expect(document.documentElement.lang).toBe('ar');
  });

  it('keeps French left-to-right', async () => {
    render(withMenu('en'));
    fireEvent.click(screen.getByRole('button', { name: 'Choose a language' }));
    fireEvent.click(await screen.findByText('Français'));
    await waitFor(() => expect(document.documentElement.getAttribute('dir')).toBe('ltr'));
    expect(document.documentElement.lang).toBe('fr');
  });
});