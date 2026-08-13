'use client';

// ─── Experiment page — loads a seed definition into the shared engine ─────────

import { useEffect } from 'react';
import { notFound } from 'next/navigation';
import { LabProvider, useLab } from '@/context/LabContext';
import { LabHost } from '@/components/lab/LabHost';
import { LabControls } from '@/components/lab/LabControls';
import { LabNotebookPanel } from '@/components/lab/LabNotebookPanel';
import { SyllabusRules } from '@/components/lab/SyllabusRules';
import { getSeed } from '@/lib/lab/experiments';

function ExperimentInner({ id }: { id: string }) {
  const { ready, initError, retryInit, loadExperiment, definition, engine } = useLab();

  useEffect(() => {
    if (ready) {
      if (!getSeed(id)) {
        notFound();
        return;
      }
      void loadExperiment(id);
    }
  }, [ready, id, loadExperiment]);

  if (initError) {
    return (
      <div className="flex h-[calc(100dvh-5.5rem)] flex-col items-center justify-center gap-4 rounded-2xl border border-red-200 bg-red-50/60 p-10 text-center dark:border-red-900 dark:bg-red-950/20">
        <h2 className="text-lg font-semibold text-red-700 dark:text-red-400">
          Laboratory initialization failed
        </h2>
        <p className="max-w-md text-sm text-slate-600 dark:text-slate-300">
          Something went wrong while the physics laboratory was being prepared.
          {process.env.NODE_ENV === 'development' && (
            <span className="mt-2 block break-words font-mono text-xs text-red-600 dark:text-red-400">
              {initError}
            </span>
          )}
        </p>
        <button
          onClick={() => void retryInit()}
          className="rounded-xl bg-blue-600 px-4 py-2 text-sm font-medium text-white transition hover:bg-blue-500"
        >
          Retry
        </button>
      </div>
    );
  }

  return (
    <div className="relative h-[calc(100dvh-5.5rem)] overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800">
      {engine && definition ? (
        <>
          <LabHost groundY={definition.world.groundY} className="h-full" />
          <LabControls />
          <div className="absolute bottom-4 left-4 z-10">
            <SyllabusRules />
          </div>
          <LabNotebookPanel definitionKey={id} />
        </>
      ) : (
        <div className="flex h-full items-center justify-center text-sm text-slate-500">
          Loading the laboratory…
        </div>
      )}
    </div>
  );
}

export default function ExperimentPage({ params }: { params: { experimentId: string } }) {
  return (
    <LabProvider>
      <ExperimentInner id={params.experimentId} />
    </LabProvider>
  );
}