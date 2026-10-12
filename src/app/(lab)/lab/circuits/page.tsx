import { CircuitLabLoader } from '@/components/labs/circuits/CircuitLabLoader';

export const metadata = {
  title: 'Circuit Lab — R1 University',
  description:
    'Design, simulate and measure electronic circuits: schematic editor, DC and transient analysis in local Web Workers, and a multichannel oscilloscope.',
};

export default function CircuitLabPage() {
  return <CircuitLabLoader />;
}
