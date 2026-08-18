import { getServerRoles } from '@/lib/auth/rbac';
import ForbiddenView from '@/components/ForbiddenView';
import TeacherProgression from '@/components/teacher/TeacherProgression';

export const metadata = { title: 'Learner Progression | R1 University' };

export const dynamic = 'force-dynamic';

export default async function TeacherProgressionPage() {
  const roles = await getServerRoles();
  if (!roles.includes('teacher') && !roles.includes('admin')) return <ForbiddenView />;
  return <TeacherProgression />;
}