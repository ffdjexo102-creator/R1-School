'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Search, AlertCircle, Loader2, Trash2 } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';

interface AdminUser {
  user_id: string;
  display_name: string;
  email: string;
  roles: string[];
}

const ROLE_OPTIONS = ['student', 'teacher', 'admin'];

const roleBadgeVariant = (role: string): 'ai' | 'warning' | 'secondary' =>
  role === 'admin' ? 'ai' : role === 'teacher' ? 'warning' : 'secondary';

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
    <Card>
      <CardHeader className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <CardTitle>User Role & Access Management</CardTitle>
          <CardDescription>
            Assign roles server-side. Students cannot change their own role.
          </CardDescription>
        </div>
        <div className="relative w-full md:w-64">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
          <Input
            placeholder="Search users..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="pl-9 h-9 text-xs bg-slate-50"
          />
        </div>
      </CardHeader>
      <CardContent>
        {error && (
          <div className="mb-4 flex items-center gap-2 rounded-xl border border-red-200 dark:border-red-500/20 bg-red-50 dark:bg-red-500/10 px-4 py-3 text-xs font-medium text-red-700 dark:text-red-400">
            <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          </div>
        )}
        {loading ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading users…
          </div>
        ) : (
          <>
            {/* Mobile: card rows instead of the wide table (table stays for ≥md) */}
            <div className="md:hidden space-y-3 p-4">
            {filtered.map((u) => {
              const available = ROLE_OPTIONS.filter((r) => !u.roles.includes(r));
              const busyKey = (a: string, r: string) => `${a}:${u.user_id}:${r}`;
              return (
                <div
                  key={u.user_id}
                  className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 space-y-3"
                >
                  <div className="flex items-center gap-3">
                    <div className="h-10 w-10 rounded-full bg-slate-100 dark:bg-slate-800 font-bold text-xs flex items-center justify-center border text-slate-700 dark:text-slate-300 dark:border-slate-700 shrink-0">
                      {initialsOf(u.display_name)}
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                        {u.display_name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                        {u.email || '—'}
                      </p>
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5">
                    {u.roles.map((r) => (
                      <span key={r} className="inline-flex items-center gap-1">
                        <Badge variant={roleBadgeVariant(r)} className="text-[10px] capitalize">
                          {r}
                        </Badge>
                        <button
                          type="button"
                          disabled={busy === busyKey('remove', r)}
                          onClick={() => changeRole(u, r, 'remove')}
                          className="-m-1 flex h-7 w-7 items-center justify-center rounded-md text-[10px] font-semibold text-red-500 hover:bg-red-50 hover:text-red-700 disabled:opacity-50 dark:hover:bg-red-950/40"
                          title={`Remove ${r} role`}
                          aria-label={`Remove ${r} role`}
                        >
                          ✕
                        </button>
                      </span>
                    ))}
                    {u.roles.length === 0 && <span className="text-[10px] text-slate-400">no roles</span>}
                  </div>

                  <div className="flex items-center gap-2">
                    <Select
                      value=""
                      onChange={(e) => {
                        if (e.target.value) {
                          changeRole(u, e.target.value, 'assign');
                          e.target.value = '';
                        }
                      }}
                      className="flex-1"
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
                        variant="destructive"
                        onClick={() => setDeleteConfirm(u.user_id)}
                        className="h-10"
                        title="Delete user account"
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    )}
                  </div>

                  {deleteConfirm === u.user_id && (
                    <div className="rounded-xl bg-red-50/60 dark:bg-red-500/10 p-3 space-y-3">
                      <p className="text-[11px] text-red-700 dark:text-red-400">
                        Permanently delete <strong>{u.display_name}</strong>? Their profile, roles, XP,
                        projects, community posts, chats and lessons are removed forever. This cannot be
                        undone.
                      </p>
                      <div className="flex gap-2">
                        <Button
                          size="sm"
                          variant="outline"
                          className="flex-1"
                          disabled={deleting !== null}
                          onClick={() => setDeleteConfirm(null)}
                        >
                          Cancel
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          className="flex-1"
                          disabled={deleting !== null}
                          onClick={() => handleDelete(u)}
                        >
                          {deleting === u.user_id ? (
                            <>
                              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Deleting…
                            </>
                          ) : (
                            'Delete account'
                          )}
                        </Button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
            {filtered.length === 0 && (
              <p className="py-8 text-center text-xs text-slate-400">
                {search ? 'No users match your search.' : 'No users found.'}
              </p>
            )}
          </div>

          {/* Desktop: wide table (unchanged) */}
          <div className="hidden md:block overflow-x-auto">
            <table className="w-full text-left text-xs text-slate-600">
              <thead className="bg-slate-50 dark:bg-slate-800/70 uppercase text-[10px] text-slate-400 font-semibold border-b border-slate-200 dark:border-slate-700">
                <tr>
                  <th className="px-4 py-3">User</th>
                  <th className="px-4 py-3">Email</th>
                  <th className="px-4 py-3">Roles</th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((u) => {
                  const available = ROLE_OPTIONS.filter((r) => !u.roles.includes(r));
                  const busyKey = (a: string, r: string) => `${a}:${u.user_id}:${r}`;
                  return (
                    <React.Fragment key={u.user_id}>
                      <tr className="hover:bg-slate-50/50 dark:hover:bg-slate-800/40">
                      <td className="px-4 py-3 font-semibold text-slate-900 dark:text-slate-100 flex items-center gap-2">
                        <div className="h-7 w-7 rounded-full bg-slate-100 dark:bg-slate-800 font-bold text-[10px] flex items-center justify-center border text-slate-700 dark:text-slate-300 dark:border-slate-700">
                          {initialsOf(u.display_name)}
                        </div>
                        {u.display_name}
                      </td>
                      <td className="px-4 py-3">{u.email || '—'}</td>
                      <td className="px-4 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {u.roles.map((r) => (
                            <span key={r} className="inline-flex items-center gap-1">
                              <Badge variant={roleBadgeVariant(r)} className="text-[10px] capitalize">
                                {r}
                              </Badge>
                              <button
                                type="button"
                                disabled={busy === busyKey('remove', r)}
                                onClick={() => changeRole(u, r, 'remove')}
                                className="-m-1 flex h-7 w-7 items-center justify-center rounded-md text-[10px] font-semibold text-red-500 hover:bg-red-50 hover:text-red-700 disabled:opacity-50 dark:hover:bg-red-950/40"
                                title={`Remove ${r} role`}
                                aria-label={`Remove ${r} role`}
                              >
                                ✕
                              </button>
                            </span>
                          ))}
                          {u.roles.length === 0 && <span className="text-[10px] text-slate-400">no roles</span>}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-right">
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
                      <tr className="bg-red-50/60 dark:bg-red-500/10">
                        <td colSpan={4} className="px-4 py-3">
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <p className="text-[11px] text-red-700 dark:text-red-400 max-w-xl">
                              Permanently delete <strong>{u.display_name}</strong>? Their profile, roles, XP,
                              projects, community posts, chats and lessons are removed forever. This cannot be
                              undone.
                            </p>
                            <div className="flex gap-2">
                              <Button
                                size="sm"
                                variant="outline"
                                disabled={deleting !== null}
                                onClick={() => setDeleteConfirm(null)}
                              >
                                Cancel
                              </Button>
                              <Button
                                size="sm"
                                variant="destructive"
                                disabled={deleting !== null}
                                onClick={() => handleDelete(u)}
                              >
                                {deleting === u.user_id ? (
                                  <>
                                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Deleting…
                                  </>
                                ) : (
                                  'Delete account'
                                )}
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
                    <td colSpan={4} className="px-4 py-8 text-center text-slate-400">
                      {search ? 'No users match your search.' : 'No users found.'}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}