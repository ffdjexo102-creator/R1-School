import { notFound } from 'next/navigation';
import { SIMULATIONS, getSimulationById } from '@/lib/phet/registry';
import { SimulationWorkspace } from '@/components/phet/SimulationWorkspace';

export const dynamicParams = false;

export function generateStaticParams() {
  return SIMULATIONS.map((sim) => ({ simId: sim.id }));
}

export async function generateMetadata(props: { params: Promise<{ simId: string }> }) {
  const params = await props.params;
  const sim = getSimulationById(params.simId);
  if (!sim) return { title: 'Simulation not found — R1 Simulation Library' };
  return {
    title: `${sim.title} — R1 Simulation Library · ${sim.discipline} · PhET`,
    description: sim.description,
  };
}

export default async function SimulationRoute(props: { params: Promise<{ simId: string }> }) {
  const params = await props.params;
  const sim = getSimulationById(params.simId);
  if (!sim) notFound();
  return <SimulationWorkspace sim={sim} />;
}