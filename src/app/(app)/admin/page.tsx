import { getServerRoles } from '@/lib/auth/rbac';
import ForbiddenView from '@/components/ForbiddenView';
import AdminDashboard from '@/components/admin/AdminDashboard';

export const metadata = { title: 'Admin | R1 University' };

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const roles = await getServerRoles();
  if (!roles.includes('admin')) return <ForbiddenView />;
  return <AdminDashboard />;
}
