import { CadLoader } from '@/components/labs/cad/CadLoader';

export const metadata = {
  title: 'CAD Lab — R1 University',
  description:
    'Draft precise 2D sketches with geometric constraints: points, lines, circles, and a real constraint solver with conflict detection. Whiteboard by day, blackboard by night.',
};

export default function CadLabPage() {
  return <CadLoader />;
}
