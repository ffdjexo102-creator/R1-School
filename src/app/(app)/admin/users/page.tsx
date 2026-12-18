import { getServerRoles } from '@/lib/auth/rbac';
import ForbiddenView from '@/components/ForbiddenView';
import UserManagement from '@/components/admin/UserManagement';

export const metadata = { title: 'Role Management | R1 University' };

export const dynamic = 'force-dynamic';

export default async function AdminUsersPage() {
  const roles = await getServerRoles();
  if (!roles.includes('admin')) return <ForbiddenView />;
  return (
    <div className="mx-auto max-w-6xl space-y-10 pb-10">
      <header>
        <p className="r1-kicker text-[var(--color-text-disabled)]">R1 University · Administration</p>
        <h1 className="r1-display mt-2 text-[30px] font-normal leading-[1.15] text-[var(--color-text-primary)]">
          Role management
        </h1>
        <p className="mt-3 max-w-2xl text-[13.5px] leading-relaxed text-[var(--color-text-secondary)]">
          Admin-only interface. Role changes are enforced server-side; users can never assign
          roles to themselves.
        </p>
        <div className="mt-4 space-y-[3px]" aria-hidden="true">
          <div className="r1-rule" />
          <div className="r1-rule-sub" />
        </div>
      </header>
      <UserManagement />
    </div>
  );
}