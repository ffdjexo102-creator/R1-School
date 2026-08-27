'use client';

/**
 * R1 Studio — application menu bar.
 *
 * Renders the MENUS structure from commands.ts. Every item dispatches a real
 * command; separators and disabled future-phase entries are rendered as such.
 */

import React, { useEffect, useRef } from 'react';
import { MENUS, formatKeybinding, getCommand, type CommandContext } from './commands';
import { useWorkbench } from './store';

export function MenuBar({ commandContext }: { commandContext: CommandContext }) {
  const { state, dispatch } = useWorkbench();
  const barRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!state.menuOpen) return;
    const onDown = (e: MouseEvent) => {
      if (barRef.current && !barRef.current.contains(e.target as Node)) {
        dispatch({ type: 'menu', menu: null });
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') dispatch({ type: 'menu', menu: null });
    };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [state.menuOpen, dispatch]);

  return (
    <div
      ref={barRef}
      className="flex h-8 shrink-0 select-none items-center gap-0.5 border-b border-[#2b3240] bg-[#1a2029] px-1.5"
      role="menubar"
    >
      <span className="mr-2 flex items-center gap-1.5 pl-1 pr-2 text-[12px] font-semibold tracking-wide text-slate-200">
        <span className="inline-block h-3.5 w-3.5 rounded-sm bg-blue-500" aria-hidden />
        R1 Studio
      </span>
      {MENUS.map((menu) => {
        const open = state.menuOpen === menu.id;
        return (
          <div key={menu.id} className="relative">
            <button
              role="menuitem"
              aria-haspopup="menu"
              aria-expanded={open}
              onClick={() => dispatch({ type: 'menu', menu: open ? null : menu.id })}
              onMouseEnter={() => {
                if (state.menuOpen && state.menuOpen !== menu.id) {
                  dispatch({ type: 'menu', menu: menu.id });
                }
              }}
              className={
                open
                  ? 'rounded-[4px] bg-[#2b3240] px-2 py-1 text-[12px] text-slate-100'
                  : 'rounded-[4px] px-2 py-1 text-[12px] text-slate-300 hover:bg-[#242b36]'
              }
            >
              {menu.label}
            </button>
            {open && (
              <div
                role="menu"
                className="absolute left-0 top-full z-50 mt-0.5 min-w-[240px] rounded-md border border-[#333c4a] bg-[#222835] py-1 shadow-xl shadow-black/40"
              >
                {menu.items.map((item, i) => {
                  if (item.separator) {
                    return <div key={`sep-${i}`} className="my-1 border-t border-[#333c4a]" />;
                  }
                  if (!item.commandId) return null;
                  const command = getCommand(item.commandId);
                  if (!command) return null;
                  return (
                    <button
                      key={command.id}
                      role="menuitem"
                      onClick={() => {
                        dispatch({ type: 'menu', menu: null });
                        command.run(commandContext);
                      }}
                      className="flex w-full items-center justify-between gap-6 px-3 py-[5px] text-left text-[12px] text-slate-200 hover:bg-blue-600/90 hover:text-white"
                    >
                      <span>{command.title}</span>
                      {command.keybinding && (
                        <span className="text-[11px] text-slate-400">
                          {formatKeybinding(command.keybinding)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        );
      })}
      <div className="ml-auto flex items-center gap-1">
        <ProjectSwitcher commandContext={commandContext} />
      </div>
    </div>
  );
}

function ProjectSwitcher(_props: { commandContext: CommandContext }) {
  const { state, openProject } = useWorkbench();
  if (state.projects.length <= 1 || !state.project) return null;
  return (
    <select
      value={state.project.id}
      onChange={(e) => void openProject(e.target.value)}
      aria-label="Switch project"
      className="max-w-[220px] cursor-pointer truncate rounded-[4px] border border-[#2b3240] bg-[#222835] px-2 py-1 text-[11px] text-slate-300 outline-none hover:border-[#3b4553]"
    >
      {state.projects.map((p) => (
        <option key={p.id} value={p.id}>
          {p.name}
        </option>
      ))}
    </select>
  );
}
