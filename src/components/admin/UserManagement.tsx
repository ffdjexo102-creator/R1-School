'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Search, X, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { R1Section, R1Empty, R1Loading, R1Error } from '@/components/r1/R1';

interface AdminUser {
  user_id: string;
  display_name: string;
  email: string;
  roles: string[];
}

const ROLE_OPTIONS = ['student', 'teacher', 'admin'];

function initialsOf(name: string) {
  return name
    .split(' ')
    .map((n) => n[0])
    .filter(Boolean)
    .join('')
    .slice(0, 2)
    .toUpperCase();
}

export default function UserManagement() {
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState('');
  const [search, setSearch] = useState('');
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/admin/roles');
      if (!res.ok) {
        const body = await res.json().catch(() => null);
        throw new Error(body?.error || `Request failed (${res.status})`);
      }
      const data = await res.json();
      setUsers(data.users ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load users.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const changeRole = async (user: AdminUser, role: string, action: 'assign' | 'remove') => {
    setBusy(`${action}:${user.user_id}:${role}`);
    setError('');
    try {
      const res = await fetch('/api/admin/roles', {
        method: action === 'assign' ? 'POST' : 'DELETE',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetUserId: user.user_id, role }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(body?.error || `Request failed (${res.status})`);
      }
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Operation failed.');
    } finally {
      setBusy('');
    }
  };

  const handleDelete = async (user: AdminUser) => {
    setDeleting(user.user_id);
    setError('');
    try {
      const res = await fetch('/api/admin/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ targetUserId: user.user_id }),
      });
      const body = await res.json().catch(() => null);
      if (!res.ok) {
        throw new Error(body?.error || `Request failed (${res.status})`);
      }
      setDeleteConfirm(null);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Deletion failed.');
      setDeleteConfirm(null);
    } finally {
      setDeleting(null);
    }
  };

  const filtered = users.filter(
    (u) =>
      u.display_name.toLowerCase().includes(search.toLowerCase()) ||
      u.email.toLowerCase().includes(search.toLowerCase())
  );

  return (
    <R1Section
      label="Users"
      hint={`${filtered.length} accounts`}
      action={
        <div className="relative w-full md:w-64">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
          <Input
            placeholder="Search users…"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Search users"
            className="h-8 pl-9 text-xs"
          />
        </div>
      }
    >
      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
        Assign roles server-side. Students cannot change their own role.
      </p>
      {error && <R1Error message={error} />}
        {loading ? (
          <R1Loading label="Loading users" rows={4} />
        ) : (
          <>
            {/* Mobile: ledger rows instead of the wide table (table stays for ≥md) */}
            <ol className="mt-1 md:hidden">
            {filtered.map((u) => {
              const available = ROLE_OPTIONS.filter((r) => !u.roles.includes(r));
              const busyKey = (a: string, r: string) => `${a}:${u.user_id}:${r}`;
              return (
                <li
                  key={u.user_id}
                  className="border-t border-slate-200 py-4 last:border-b dark:border-slate-800"
                >
                  <div className="flex items-center gap-3">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full border border-slate-200 bg-slate-100 text-[10px] font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                      {initialsOf(u.display_name)}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-[14px] font-semibold text-slate-900 dark:text-slate-100">
                        {u.display_name}
                      </p>
                      <p className="truncate text-xs text-slate-500 dark:text-slate-400">
                        {u.email || '—'}
                      </p>
                    </div>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1">
                    {u.roles.map((r) => (
                      <span key={r} className="inline-flex items-center gap-1 text-[11px] capitalize text-slate-600 dark:text-slate-300">
                        {r}
                        <button
                          type="button"
                          disabled={busy === busyKey('remove', r)}
                          onClick={() => changeRole(u, r, 'remove')}
                          className="flex h-6 w-6 items-center justify-center rounded-[6px] text-slate-400 transition-colors hover:bg-slate-100 hover:text-red-600 disabled:opacity-50 dark:hover:bg-slate-800 min-h-[44px] min-w-[44px]"
                          title={`Remove ${r} role`}
                          aria-label={`Remove ${r} role from ${u.display_name}`}
                        >
                          <X className="h-3 w-3" />
                        </button>
                      </span>
                    ))}
                    {u.roles.length === 0 && <span className="text-[11px] text-slate-400">no roles</span>}
                  </div>

                    <div className="mt-2 flex items-center gap-2">
                    <Select
                      size="sm"
                      value=""
                      onChange={(e) => {
                        if (e.target.value) {
                          changeRole(u, e.target.value, 'assign');
                          e.target.value = '';
                        }
                      }}
                      aria-label={`Assign role to ${u.display_name}`}
                      className="flex-1 min-h-[44px]"
                    >
                      <option value="">Assign role…</option>
                      {available.map((r) => (
                        <option key={r} value={r}>
                          {busy === busyKey('assign', r) ? 'Assigning…' : r}
                        </option>
                      ))}
                    </Select>
                    {!u.roles.includes('admin') && (
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => setDeleteConfirm(u.user_id)}
                        className="h-8 w-8 p-0 text-slate-400 hover:text-red-600 min-h-[44px] min-w-[44px]"
                        title="Delete user account"
                        aria-label={`Delete ${u.display_name}`}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    )}
                  </div>

                  {deleteConfirm === u.user_id && (
                    <div className="mt-3 space-y-3 border-t border-slate-200 pt-3 dark:border-slate-800">
                      <p className="text-xs font-medium text-red-700 dark:text-red-300">
                        Permanently delete <strong>{u.display_name}</strong>? Their profile, roles, XP,
                        projects, community posts, chats and lessons are removed forever. This cannot be
                        undone.
                      </p>
                      <div className="flex gap-2 r1-form-actions">
                        <Button
                          size="sm"
                          variant="outline"
                          className="flex-1 text-xs min-h-[44px]"
                          disabled={deleting !== null}
                          onClick={() => setDeleteConfirm(null)}
                        >
                          Cancel
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          className="flex-1 text-xs min-h-[44px]"
                          disabled={deleting !== null}
                          onClick={() => handleDelete(u)}
                        >
                          {deleting === u.user_id ? 'Deleting…' : 'Delete account'}
                        </Button>
                      </div>
                    </div>
                  )}
                </li>
              );
            })}
            {filtered.length === 0 && (
              <R1Empty title={search ? 'No users match your search.' : 'No users found.'} />
            )}
          </ol>

          {/* Desktop: wide table (unchanged) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full min-w-[560px] border-collapse text-left">
              <thead>
                <tr className="border-t-2 border-slate-900 dark:border-slate-100">
                  <th scope="col" className="py-2.5 pr-4 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">User</th>
                  <th scope="col" className="py-2.5 pr-4 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Email</th>
                  <th scope="col" className="py-2.5 pr-4 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Roles</th>
                  <th scope="col" className="py-2.5 text-right text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Actions</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((u) => {
                  const available = ROLE_OPTIONS.filter((r) => !u.roles.includes(r));
                  const busyKey = (a: string, r: string) => `${a}:${u.user_id}:${r}`;
                  return (
                    <React.Fragment key={u.user_id}>
                      <tr className="border-t border-slate-200 dark:border-slate-800">
                      <td className="flex items-center gap-2 py-3 pr-4 text-[13px] font-medium text-slate-800 dark:text-slate-200">
                        <div className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border bg-slate-100 text-[10px] font-bold text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300">
                          {initialsOf(u.display_name)}
                        </div>
                        <span className="truncate" title={u.display_name}>{u.display_name}</span>
                      </td>
                      <td className="py-3 pr-4 text-xs text-slate-500">{u.email || '-'}</td>
                      <td className="py-3 pr-4">
                        <div className="flex flex-wrap gap-x-3 gap-y-1">
                          {u.roles.map((r) => (
                            <span key={r} className="inline-flex items-center gap-1 text-xs capitalize text-slate-700 dark:text-slate-300">
                              {r}
                              <button
                                type="button"
                                disabled={busy === busyKey('remove', r)}
                                onClick={() => changeRole(u, r, 'remove')}
                                className="flex h-6 w-6 items-center justify-center rounded-[6px] text-slate-400 transition-colors hover:bg-slate-100 hover:text-red-600 disabled:opacity-50 dark:hover:bg-slate-800"
                                title={`Remove ${r} role`}
                                aria-label={`Remove ${r} role from ${u.display_name}`}
                              >
                                <X className="h-3 w-3" />
                              </button>
                            </span>
                          ))}
                          {u.roles.length === 0 && <span className="text-[11px] text-slate-400">no roles</span>}
                        </div>
                      </td>
                      <td className="py-3 text-right">
                        <div className="flex items-center justify-end gap-2">
                          <Select
                            size="sm"
                            className="w-auto"
                            value=""
                            onChange={(e) => {
                              if (e.target.value) {
                                changeRole(u, e.target.value, 'assign');
                                e.target.value = '';
                              }
                            }}
                          >
                            <option value="">Assign role…</option>
                            {available.map((r) => (
                              <option key={r} value={r}>
                                {busy === busyKey('assign', r) ? 'Assigning…' : r}
                              </option>
                            ))}
                          </Select>
                          {!u.roles.includes('admin') && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() => setDeleteConfirm(u.user_id)}
                              className="text-red-500 hover:text-red-700 hover:bg-red-50 dark:hover:bg-red-500/10"
                              title="Delete user account"
                            >
                              <Trash2 className="h-3.5 w-3.5" />
                            </Button>
                          )}
                        </div>
                      </td>
                    </tr>
                    {deleteConfirm === u.user_id && (
                      <tr className="border-t border-slate-200 dark:border-slate-800">
                        <td colSpan={4} className="py-3">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <p className="max-w-xl text-xs font-medium text-red-700 dark:text-red-300">
                              Permanently delete <strong>{u.display_name}</strong>? Their profile, roles, XP,
                              projects, community posts, chats and lessons are removed forever. This cannot be
                              undone.
                            </p>
                            <div className="flex gap-2">
                              <Button
                                size="sm"
                                variant="outline"
                                className="text-xs"
                                disabled={deleting !== null}
                                onClick={() => setDeleteConfirm(null)}
                              >
                                Cancel
                              </Button>
                              <Button
                                size="sm"
                                variant="destructive"
                                className="text-xs"
                                disabled={deleting !== null}
                                onClick={() => handleDelete(u)}
                              >
                                {deleting === u.user_id ? 'Deleting…' : 'Delete account'}
                              </Button>
                            </div>
                          </div>
                        </td>
                      </tr>
                    )}
                    </React.Fragment>
                  );
                })}
                {filtered.length === 0 && (
                  <tr>
                    <td colSpan={4} className="border-t border-slate-200 py-6 dark:border-slate-800">
                      <p className="text-[13px] font-medium text-slate-700 dark:text-slate-300">
                        {search ? 'No users match your search.' : 'No users found.'}
                      </p>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          </>
        )}
    </R1Section>
  );
}