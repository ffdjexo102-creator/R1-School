// ─── Lab home — choose an experiment or open the builder ──────────────────────
import Link from 'next/link';
import { FlaskConical, Hammer, Microscope, Waves, Zap, Sun, CircuitBoard, Flame, Gauge, Atom, Radiation } from 'lucide-react';
import { EXPERIMENT_SEEDS } from '@/lib/lab/experiments';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

const DIFFICULTY_LABEL: Record<number, string> = { 1: 'Beginner', 2: 'Intermediate', 3: 'Advanced' };

const SIM_CARDS = [
  { href: '/lab/waves', title: 'Waves — Superposition', desc: 'Resultant computed as the exact sum of waves; standing waves, nodes, interference.', Icon: Waves, color: 'text-cyan-500' },
  { href: '/lab/fields', title: 'Electric Fields — Superposition', desc: 'Coulomb field/potential superposition; launch a test charge and watch F = qE.', Icon: Zap, color: 'text-amber-500' },
  { href: '/lab/optics', title: 'Optics — Snell & Lenses', desc: 'Rays from Snell’s law, TIR beyond the critical angle, images from 1/f = 1/u + 1/v.', Icon: Sun, color: 'text-orange-500' },
  { href: '/lab/circuits', title: 'Circuits — Ohm & Kirchhoff', desc: 'V = IR with live KVL/KCL checks across series, parallel and mixed networks.', Icon: CircuitBoard, color: 'text-emerald-500' },
  { href: '/lab/thermo', title: 'Thermodynamics — Gas Laws', desc: 'P–V processes from PV = nRT; W, Q, ΔU with a first-law check on every path.', Icon: Flame, color: 'text-red-500' },
  { href: '/lab/relativity', title: 'Special Relativity', desc: 'γ live: time dilation, length contraction, momentum and E = γmc².', Icon: Gauge, color: 'text-violet-500' },
  { href: '/lab/quantum', title: 'Quantum — Photoelectric & Spectra', desc: 'E = hf, K_max = hf − Φ, and hydrogen lines from Eₙ = −13.6/n².', Icon: Atom, color: 'text-fuchsia-500' },
  { href: '/lab/nuclear', title: 'Nuclear — Decay Law', desc: 'N(t) = N₀·2^(−t/t½) with half-life checkpoints and live activity.', Icon: Radiation, color: 'text-lime-500' },
  { href: '/lab/sandbox', title: 'Open the sandbox', desc: 'Free lab: place objects, set velocities, tune gravity and measure live.', Icon: Microscope, color: 'text-blue-500' },
];

export default function LabHomePage() {
  const seeds = EXPERIMENT_SEEDS.map((s) => s.build());

  return (
    <div className="mx-auto max-w-5xl">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Physics Laboratory</h1>
          <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
            Run real physics simulations, tune parameters, and measure the outcome.
          </p>
        </div>
        <Link
          href="/lab/sandbox"
          className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          <Microscope className="h-4 w-4" />
          Open the sandbox
        </Link>
        <Link
          href="/lab/builder"
          className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2 text-sm font-medium text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
        >
          <Hammer className="h-4 w-4" />
          Open the builder
        </Link>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {seeds.map((def) => (
          <Link key={def.id} href={`/lab/${def.id}`} className="group">
            <Card className="h-full transition group-hover:border-blue-500/50 group-hover:shadow-elevated">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <FlaskConical className="h-5 w-5 text-blue-600" />
                  <span className="text-xs font-medium uppercase tracking-wide text-slate-400">
                    {DIFFICULTY_LABEL[def.difficulty]}
                  </span>
                </div>
                <CardTitle className="group-hover:text-blue-600 dark:group-hover:text-blue-400">
                  {def.title}
                </CardTitle>
                <CardDescription className="line-clamp-3">{def.description}</CardDescription>
              </CardHeader>
              <CardContent className="space-y-2">
                <div className="flex flex-wrap gap-1.5">
                  {def.objectives.slice(0, 3).map((o) => (
                    <span
                      key={o}
                      className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                    >
                      {o}
                    </span>
                  ))}
                </div>
                <p className="text-xs text-slate-400">
                  {def.objects.length} object{def.objects.length === 1 ? '' : 's'} ·{' '}
                  {def.measurements.length} measurement{def.measurements.length === 1 ? '' : 's'}
                </p>
              </CardContent>
            </Card>
          </Link>
        ))}

        {/* rule-simulated physics labs across the syllabus */}
        {SIM_CARDS.map(({ href, title, desc, Icon, color }) => (
          <Link key={href} href={href} className="group">
            <Card className="h-full transition group-hover:border-blue-500/50 group-hover:shadow-elevated">
              <CardHeader>
                <div className="flex items-center gap-2">
                  <Icon className={`h-5 w-5 ${color}`} />
                  <span className="text-xs font-medium uppercase tracking-wide text-slate-400">Simulation</span>
                </div>
                <CardTitle className="group-hover:text-blue-600 dark:group-hover:text-blue-400">{title}</CardTitle>
                <CardDescription>{desc}</CardDescription>
              </CardHeader>
            </Card>
          </Link>
        ))}

        <Link href="/lab/builder" className="group">
          <Card className="flex h-full items-center justify-center border-dashed text-center transition group-hover:border-blue-500/50">
            <CardContent className="flex flex-col items-center gap-3 py-10">
              <Hammer className="h-8 w-8 text-slate-400" />
              <div>
                <p className="font-semibold text-slate-700 dark:text-slate-200">Build your own</p>
                <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
                  Place objects, forces and measurements from scratch.
                </p>
              </div>
            </CardContent>
          </Card>
        </Link>
      </div>
    </div>
  );
}