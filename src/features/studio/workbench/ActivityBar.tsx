'use client';

/**
 * R1 Studio — activity bar (left rail).
 *
 * Explorer and Search are live. Source Control / Run & Debug slots render
 * as disabled future-phase entries with honest tooltips — they become active
 * in their own phases. No Extensions slot exists by design.
 */

import React from 'react';
import {
  Files,
  Search,
  GitBranch,
  Play,
  CircleDot,
} from 'lucide-react';
import { useWorkbench } from './store';

const FUTURE_SLOTS = [
  { icon: GitBranch, label: 'Source Control — arrives with source control' },
  { icon: Play, label: 'Run and Debug — arrives with the run system' },
] as const;

export function ActivityBar() {
  const { state, dispatch } = useWorkbench();

  const showView = (view: 'explorer' | 'search') => {
    // Same-view click toggles the sidebar; other-view click switches.
    if (state.sidebarVisible && state.sidebarView === view) {
      dispatch({ type: 'toggle-sidebar' });
    } else {
      dispatch({ type: 'sidebar-view', view });
    }
  };

  return (
    <nav
      aria-label="Activity bar"
      className="flex w-12 shrink-0 flex-col items-center gap-1 border-r border-[#2b3240] bg-[#1a2029] py-2"
    >
      <button
        title="Explorer (Ctrl+B)"
        aria-label="Show Explorer"
        onClick={() => showView('explorer')}
        className={
          state.sidebarVisible && state.sidebarView === 'explorer'
            ? 'flex h-10 w-10 items-center justify-center rounded-md text-blue-400'
            : 'flex h-10 w-10 items-center justify-center rounded-md text-slate-500 hover:text-slate-300'
        }
      >
        <Files className="h-5 w-5" />
      </button>

      <button
        title="Search (Ctrl+Shift+F)"
        aria-label="Show Search"
        onClick={() => showView('search')}
        className={
          state.sidebarVisible && state.sidebarView === 'search'
            ? 'flex h-10 w-10 items-center justify-center rounded-md text-blue-400'
            : 'flex h-10 w-10 items-center justify-center rounded-md text-slate-500 hover:text-slate-300'
        }
      >
        <Search className="h-5 w-5" />
      </button>

      {FUTURE_SLOTS.map(({ icon: Icon, label }) => (
        <button
          key={label}
          title={label}
          disabled
          aria-disabled
          className="flex h-10 w-10 cursor-not-allowed items-center justify-center rounded-md text-slate-600"
        >
          <Icon className="h-5 w-5" />
        </button>
      ))}

      <div className="mt-auto flex flex-col items-center gap-1">
        <span
          title="Problems — no diagnostics yet"
          className="flex h-10 w-10 items-center justify-center rounded-md text-slate-600"
        >
          <CircleDot className="h-5 w-5" />
        </span>
      </div>
    </nav>
  );
}
