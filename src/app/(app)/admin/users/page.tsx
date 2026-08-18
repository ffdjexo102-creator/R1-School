import { getServerRoles } from '@/lib/auth/rbac';
import ForbiddenView from '@/components/ForbiddenView';
import UserManagement from '@/components/admin/UserManagement';

export const metadata = { title: 'Role Management | R1 University' };

export const dynamic = 'force-dynamic';

export default async function AdminUsersPage() {
  const roles = await getServerRoles();
  if (!roles.includes('admin')) return <ForbiddenView />;
  return (
    <div className="space-y-6 max-w-7xl mx-auto">
      <div>
        <h1 className="text-3xl font-bold text-slate-900 tracking-tight">Role Management</h1>
        <p className="text-sm text-slate-500 mt-1">
          Admin-only interface. Role changes are enforced server-side; users can never assign
          roles to themselves.
        </p>
      </div>
      <UserManagement />
    </div>
  );
}