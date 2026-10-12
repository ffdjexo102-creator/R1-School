import { DestructionLoader } from '@/components/labs/destruction/DestructionLoader';

export const metadata = {
  title: 'Destruction Lab — R1 University',
  description:
    'Author scenes, launch impacts, and study rigid-body fracture with a real-time physics engine: slow-motion replay, camera paths, and cinematic WebM export.',
};

export default function DestructionLabPage() {
  return <DestructionLoader />;
}
