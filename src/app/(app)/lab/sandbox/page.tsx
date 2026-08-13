'use client';

// ─── Sandbox page — interactive free lab (real physics, hands-on setup) ───────

import { LabProvider } from '@/context/LabContext';
import { LabHost } from '@/components/lab/LabHost';
import { SandboxPanel } from '@/components/lab/SandboxPanel';

export default function SandboxPage() {
  return (
    <LabProvider>
      <SandboxScene />
    </LabProvider>
  );
}

function SandboxScene() {
  return (
    <div className="relative h-[calc(100dvh-5.5rem)] overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800">
      <LabHost className="h-full" />
      <SandboxPanel />
    </div>
  );
}