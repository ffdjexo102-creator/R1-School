'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Check,
  Clock,
  Inbox,
  MessageSquare,
  Search,
  Trash2,
  User,
  UserCheck,
  UserPlus,
  X,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { cn } from '@/lib/utils';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { useChat } from '@/context/ChatContext';
import * as social from '@/lib/supabase/social';
import type { SocialFriendRequest, SocialProfile } from '@/lib/supabase/social';
import { useI18n } from '@/lib/i18n/provider';

interface FriendItem {
  id: string;
  name: string;
  username: string;
  avatarUrl?: string;
}

/**
 * People discovery inside Community: user directory, real invitations and
 * friends — preserved from the previous hub, unchanged in behavior.
 */
export default function PeoplePanel({ viewerId }: { viewerId: string }) {
  const { t, formatNumber } = useI18n();
  const router = useRouter();
  const { openConversationWithUser } = useChat();
  const [subTab, setSubTab] = useState('search');
  const [query, setQuery] = useState('');
  const [profiles, setProfiles] = useState<SocialProfile[]>([]);
  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [friendIds, setFriendIds] = useState<Set<string>>(new Set());
  const [requests, setRequests] = useState<SocialFriendRequest[]>([]);
  const [busyRequestId, setBusyRequestId] = useState<string | null>(null);
  const [notice, setNotice] = useState<{ text: string; tone: 'success' | 'error' } | null>(null);
  const noticeTimerRef = useRef<number | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const flash = useCallback((text: string, tone: 'success' | 'error' = 'success') => {
    setNotice({ text, tone });
    if (noticeTimerRef.current !== null && typeof window !== 'undefined') {
      window.clearTimeout(noticeTimerRef.current);
    }
    if (typeof window !== 'undefined') {
      noticeTimerRef.current = window.setTimeout(() => setNotice(null), 4000);
    }
  }, []);

  useEffect(() => {
    return () => {
      if (noticeTimerRef.current !== null && typeof window !== 'undefined') {
        window.clearTimeout(noticeTimerRef.current);
      }
    };
  }, []);

  const load = useCallback(async () => {
    try {
      setError('');
      const [ps, reqs, myFriends] = await Promise.all([
        social.getAllProfiles(),
        social.getFriendRequestsForUser(viewerId),
        social.getMyFriends(viewerId),
      ]);
      const knownIds = new Set(ps.map((p) => p.id));
      const ids = new Set<string>();
      const missingIds: string[] = [];
      for (const req of reqs) {
        if (req.sender_id && req.sender_id !== viewerId && !knownIds.has(req.sender_id)) {
          missingIds.push(req.sender_id);
        }
        if (req.receiver_id && req.receiver_id !== viewerId && !knownIds.has(req.receiver_id)) {
          missingIds.push(req.receiver_id);
        }
      }
      myFriends.forEach((f) => {
        const other = f.user_id === viewerId ? f.friend_id : f.user_id;
        if (other && other !== viewerId) {
          ids.add(other);
          if (!knownIds.has(other)) missingIds.push(other);
        }
      });

      let mergedProfiles = ps;
      if (missingIds.length > 0 && typeof social.getProfilesByIds === 'function') {
        try {
          const extraProfiles = await social.getProfilesByIds(missingIds);
          if (extraProfiles.length > 0) {
            const byId = new Map(ps.map((p) => [p.id, p]));
            for (const ep of extraProfiles) byId.set(ep.id, ep);
            mergedProfiles = Array.from(byId.values());
          }
        } catch {
          /* non-fatal: fall back to loaded directory slice */
        }
      }

      setProfiles(mergedProfiles);
      setRequests(reqs);
      setFriendIds(ids);
      setFriends(
        Array.from(ids)
          .map((id) => {
            const p = mergedProfiles.find((pp) => pp.id === id);
            return p
              ? {
                  id: p.id,
                  name:
                    p.display_name && !/^student$/i.test(p.display_name.trim())
                      ? p.display_name
                      : p.username
                        ? `@${p.username.replace(/^@+/, '')}`
                        : p.display_name || 'Student',
                  username: p.username,
                  avatarUrl: p.avatar_url || undefined,
                }
              : null;
          })
          .filter(Boolean) as FriendItem[],
      );
    } catch {
      setError(t('community.peopleError'));
    } finally {
      setLoading(false);
    }
  }, [viewerId, t]);

  useEffect(() => {
    load();
    const channel = social.subscribeToFriendRequests(viewerId, load);
    return () => {
      channel.unsubscribe();
    };
  }, [load, viewerId]);

  const nameOf = (p?: SocialProfile | null) => {
    const display = p?.display_name?.trim() || '';
    const uname = p?.username?.trim() || '';
    if (display && !/^student$/i.test(display)) return display;
    if (uname) return `@${uname.replace(/^@+/, '')}`;
    return display || t('community.student');
  };

  const relationStatus = (id: string): 'me' | 'friend' | 'sent' | 'received' | 'none' => {
    if (id === viewerId) return 'me';
    if (friendIds.has(id)) return 'friend';
    if (requests.some((r) => r.receiver_id === viewerId && r.sender_id === id && r.status === 'pending')) return 'received';
    if (requests.some((r) => r.sender_id === viewerId && r.receiver_id === id && r.status === 'pending')) return 'sent';
    return 'none';
  };

  const sendInvite = async (target: SocialProfile) => {
    try {
      await social.sendFriendRequest(viewerId, target.id);
      flash(t('community.inviteSent', { name: nameOf(target) }), 'success');
      load();
    } catch {
      flash(t('community.inviteFailed'), 'error');
    }
  };

  const respond = async (requestId: string, status: 'accepted' | 'rejected') => {
    setBusyRequestId(requestId);
    try {
      await social.respondToFriendRequest(requestId, status);
      await load();
    } catch {
      flash(t('community.inviteUpdateFailed'), 'error');
    } finally {
      setBusyRequestId((curr) => (curr === requestId ? null : curr));
    }
  };

  const cancelInvite = async (requestId: string) => {
    const previous = requests;
    setBusyRequestId(requestId);
    setRequests((curr) => curr.filter((r) => r.id !== requestId));
    try {
      await social.cancelFriendRequest(requestId);
      await load();
    } catch {
      setRequests(previous);
      flash(t('community.inviteUpdateFailed'), 'error');
    } finally {
      setBusyRequestId((curr) => (curr === requestId ? null : curr));
    }
  };

  const removeFriend = async (friendId: string) => {
    try {
      await social.removeFriend(viewerId, friendId);
      load();
    } catch {
      flash(t('community.removeFriendFailed'), 'error');
    }
  };

  const openChat = async (name: string, id: string) => {
    try {
      const roomId = await openConversationWithUser(id, name, '');
      router.push(`/chat?room=${roomId}`);
    } catch (e) {
      flash((e as Error)?.message || t('community.openChatFailed'), 'error');
    }
  };

  const filtered = profiles.filter((u) => {
    if (!query.trim()) return true;
    const q = query.toLowerCase();
    return (
      (u.display_name || '').toLowerCase().includes(q) ||
      (u.username || '').toLowerCase().includes(q)
    );
  });

  const incoming = requests.filter((r) => r.receiver_id === viewerId && r.status === 'pending');
  const outgoing = requests.filter((r) => r.sender_id === viewerId && r.status === 'pending');

  if (loading) {
    return (
      <div className="flex items-center justify-center py-16 text-xs text-slate-400">
        {t('community.loadingPeople')}
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {notice && (
        <div
          role={notice.tone === 'error' ? 'alert' : 'status'}
          className={cn(
            'rounded-xl border px-4 py-3 text-xs font-semibold',
            notice.tone === 'error'
              ? 'border-red-200 bg-red-50 text-red-700 dark:border-red-900 dark:bg-red-950/40 dark:text-red-300'
              : 'border-emerald-200 bg-emerald-50 text-emerald-700 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-300',
          )}
        >
          {notice.text}
        </div>
      )}
      {error && (
        <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">{error}</p>
      )}

      <Tabs value={subTab} onValueChange={setSubTab}>
        <TabsList className="flex-wrap h-auto w-full sm:w-auto">
          <TabsTrigger value="search">{t('community.directory')}</TabsTrigger>
          <TabsTrigger value="invites">
            {t('community.invitations')}
            {incoming.length > 0 && (
              <span className="ms-1.5 rounded-full bg-primary px-1.5 text-[9px] font-bold text-white">
                {formatNumber(incoming.length)}
              </span>
            )}
          </TabsTrigger>
          <TabsTrigger value="friends">{t('community.myFriends', { count: formatNumber(friends.length) })}</TabsTrigger>
        </TabsList>

        {/* Directory */}
        <TabsContent value="search" className="space-y-4">
          <Card className="p-4 dark:bg-slate-900 dark:border-slate-800">
            <div className="relative">
              <Search className="absolute start-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" aria-hidden />
              <Input
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t('community.searchStudents')}
                aria-label={t('community.searchPeople')}
                className="ps-10 h-11 bg-slate-50 dark:bg-slate-800 dark:border-slate-700 text-sm"
              />
            </div>
          </Card>
          {filtered.length === 0 ? (
            <Card className="p-8 text-center space-y-2 dark:bg-slate-900 dark:border-slate-800">
              <User className="h-8 w-8 text-slate-300 mx-auto" aria-hidden />
              <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                {query ? t('community.noStudentMatches', { query }) : t('community.noUsers')}
              </p>
            </Card>
          ) : (
            <ul className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filtered.map((u) => {
                const status = relationStatus(u.id);
                const initials =
                  (u.display_name || '?')
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((s) => s[0])
                    .join('')
                    .toUpperCase() || '?';
                return (
                  <li key={u.id}>
                    <Card className="p-4 flex items-start gap-3.5 dark:bg-slate-900 dark:border-slate-800 h-full">
                      <UserAvatar
                        src={u.avatar_url || undefined}
                        name={u.display_name || u.username}
                        size="md"
                        fallbackClassName="bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300"
                        className="rounded-full border border-slate-200 dark:border-slate-700 shrink-0"
                      />
                      <div className="flex-1 min-w-0 space-y-0.5">
                        <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate flex items-center gap-2">
                          {nameOf(u)}
                          {status === 'me' && <Badge variant="secondary" className="text-[9px]">{t('community.you')}</Badge>}
                        </p>
                        <p className="text-xs text-slate-400 truncate">@{u.username}</p>
                        <div className="pt-2 flex items-center gap-2 flex-wrap">
                          {status === 'me' ? (
                            <Badge variant="outline" className="text-[10px]">{t('community.thisIsYou')}</Badge>
                          ) : status === 'friend' ? (
                            <>
                              <Badge variant="success" className="text-[10px] gap-1"><UserCheck className="h-3 w-3" /> {t('community.friend')}</Badge>
                              <Button size="sm" variant="outline" className="h-7 text-[11px] gap-1 font-semibold" onClick={() => openChat(nameOf(u), u.id)}>
                                <MessageSquare className="h-3 w-3" /> {t('community.message')}
                              </Button>
                            </>
                          ) : status === 'received' ? (
                            (() => {
                              const req = requests.find(
                                (r) => r.sender_id === u.id && r.receiver_id === viewerId && r.status === 'pending',
                              );
                              return req ? (
                                <>
                                  <Button size="sm" className="h-7 text-[11px] font-semibold" onClick={() => respond(req.id, 'accepted')}>{t('community.accept')}</Button>
                                  <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => respond(req.id, 'rejected')}>{t('community.decline')}</Button>
                                </>
                              ) : null;
                            })()
                          ) : status === 'sent' ? (
                            <Badge variant="warning" className="text-[10px] gap-1"><Clock className="h-3 w-3" /> {t('community.invitationSent')}</Badge>
                          ) : (
                            <Button size="sm" className="h-7 text-[11px] gap-1 font-semibold" onClick={() => sendInvite(u)}>
                              <UserPlus className="h-3 w-3" /> {t('community.invite')}
                            </Button>
                          )}
                        </div>
                      </div>
                    </Card>
                  </li>
                );
              })}
            </ul>
          )}
        </TabsContent>

        {/* Invitations */}
        <TabsContent value="invites" className="space-y-6">
          <section aria-labelledby="incoming-invites" className="space-y-3">
            <h2 id="incoming-invites" className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Inbox className="h-4 w-4 text-primary" aria-hidden /> {t('community.received', { count: formatNumber(incoming.length) })}
            </h2>
            {incoming.length === 0 ? (
              <Card className="p-6 text-center dark:bg-slate-900 dark:border-slate-800">
                <p className="text-xs text-slate-400">{t('community.noPending')}</p>
              </Card>
            ) : (
              <ul className="space-y-2.5">
                {incoming.map((req) => {
                  const sender = profiles.find((p) => p.id === req.sender_id);
                  return (
                    <li key={req.id}>
                      <Card className="p-4 flex flex-wrap items-center justify-between gap-3 dark:bg-slate-900 dark:border-slate-800">
                        <div className="flex items-center gap-3 min-w-0">
                          <UserAvatar src={sender?.avatar_url || undefined} name={nameOf(sender)} size="sm" className="rounded-full border border-slate-200 dark:border-slate-700" />
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">{nameOf(sender)}</p>
                            <p className="text-xs text-slate-400 truncate">
                              {t('community.wantsToConnect', { username: sender?.username || '' })}
                            </p>
                          </div>
                        </div>
                        <div className="flex gap-2">
                          <Button
                            size="sm"
                            disabled={busyRequestId === req.id}
                            className="h-8 text-xs font-semibold"
                            onClick={() => respond(req.id, 'accepted')}
                          >
                            <Check className="h-3.5 w-3.5 me-1" /> {t('community.accept')}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            disabled={busyRequestId === req.id}
                            className="h-8 text-xs"
                            onClick={() => respond(req.id, 'rejected')}
                          >
                            <X className="h-3.5 w-3.5 me-1" /> {t('community.decline')}
                          </Button>
                        </div>
                      </Card>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section aria-labelledby="outgoing-invites" className="space-y-3">
            <h2 id="outgoing-invites" className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
              <Clock className="h-4 w-4 text-slate-400" aria-hidden /> {t('community.sentByYou', { count: formatNumber(outgoing.length) })}
            </h2>
            {outgoing.length === 0 ? (
              <Card className="p-6 text-center dark:bg-slate-900 dark:border-slate-800">
                <p className="text-xs text-slate-400">{t('community.nothingWaiting')}</p>
              </Card>
            ) : (
              <ul className="space-y-2.5">
                {outgoing.map((req) => {
                  const receiver = profiles.find((p) => p.id === req.receiver_id);
                  return (
                    <li key={req.id}>
                      <Card className="p-4 flex flex-wrap items-center justify-between gap-3 dark:bg-slate-900 dark:border-slate-800">
                        <div className="flex items-center gap-3 min-w-0">
                          <UserAvatar src={receiver?.avatar_url || undefined} name={nameOf(receiver)} size="sm" fallbackClassName="bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400" className="rounded-full border border-amber-200 dark:border-amber-900" />
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">{nameOf(receiver)}</p>
                            <p className="text-xs text-slate-400 truncate">
                              {receiver?.username ? `@${receiver.username} · ` : ''}
                              {t('community.waitingForResponse')}
                            </p>
                          </div>
                        </div>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={busyRequestId === req.id}
                          className="h-8 text-xs gap-1"
                          onClick={() => cancelInvite(req.id)}
                        >
                          <Trash2 className="h-3.5 w-3.5" /> {t('community.cancel')}
                        </Button>
                      </Card>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
        </TabsContent>

        {/* Friends */}
        <TabsContent value="friends" className="space-y-4">
          {friends.length === 0 ? (
            <Card className={cn('p-10 text-center space-y-3 dark:bg-slate-900 dark:border-slate-800')}>
              <UserPlus className="h-8 w-8 text-slate-300 mx-auto" aria-hidden />
              <h3 className="text-base font-bold text-slate-900 dark:text-slate-100">{t('community.noFriends')}</h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                {t('community.noFriendsBody')}
              </p>
              <Button size="sm" className="text-xs font-semibold" onClick={() => setSubTab('search')}>
                {t('community.browseDirectory')}
              </Button>
            </Card>
          ) : (
            <ul className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {friends.map((f) => (
                <li key={f.id}>
                  <Card className="p-4 flex items-center justify-between gap-3 dark:bg-slate-900 dark:border-slate-800">
                    <div className="flex items-center gap-3 min-w-0">
                      <UserAvatar src={f.avatarUrl} name={f.name} size="sm" className="rounded-full border border-slate-200 dark:border-slate-700" />
                      <div className="min-w-0">
                        <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">{f.name}</p>
                        <p className="text-xs text-slate-400 truncate">@{f.username}</p>
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <Button size="sm" className="h-8 text-[11px] gap-1 font-semibold" onClick={() => openChat(f.name, f.id)}>
                        <MessageSquare className="h-3 w-3" /> {t('community.message')}
                      </Button>
                      <Button size="icon" variant="ghost" className="h-8 w-8 text-slate-400 hover:text-red-500" aria-label={t('community.removeFriend', { name: f.name })} onClick={() => removeFriend(f.id)}>
                        <Trash2 className="h-3.5 w-3.5" />
                      </Button>
                    </div>
                  </Card>
                </li>
              ))}
            </ul>
          )}
        </TabsContent>
      </Tabs>
    </div>
  );
}
