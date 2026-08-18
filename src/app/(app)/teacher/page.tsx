import { getServerRoles } from '@/lib/auth/rbac';
import ForbiddenView from '@/components/ForbiddenView';
import TeacherDashboard from '@/components/teacher/TeacherDashboard';

export const metadata = { title: 'Teacher | R1 University' };

export const dynamic = 'force-dynamic';

export default async function TeacherPage() {
  const roles = await getServerRoles();
  if (!roles.includes('teacher') && !roles.includes('admin')) return <ForbiddenView />;
  return <TeacherDashboard />;
}
