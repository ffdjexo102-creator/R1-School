'use client';

import React, { useState, useEffect, useCallback, useRef } from 'react';
import { useRouter } from 'next/navigation';
import {
  Heart,
  MessageCircle,
  Send,
  TrendingUp,
  Users,
  UserPlus,
  UserCheck,
  Search,
  MessageSquare,
  Trash2,
  User,
  Inbox,
  Clock,
  Check,
  X,
  Loader2,
  AlertCircle,
  RotateCw,
  ImagePlus,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import Lightbox from '@/components/ui/Lightbox';
import { cn } from '@/lib/utils';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { useAuth, UserProfile } from '@/context/AuthContext';
import { useChat } from '@/context/ChatContext';
import { getAllRegisteredAccounts } from '@/lib/user-registry';
import * as social from '@/lib/supabase/social';
import { MAX_IMAGES_PER_MESSAGE, validateChatImage } from '@/lib/ai/openrouter-framework';
import type { SocialFriendRequest, SocialProfile, SocialPost, SocialComment } from '@/lib/supabase/social';

interface PostImage {
  id: string;
  dataUrl: string; // local preview (data: or blob:) or resolved URL / object path
}

interface PostComment {
  id: string;
  authorId?: string;
  authorName: string;
  authorAvatar: string;
  authorAvatarUrl?: string;
  content: string;
  time: string;
}

interface Post {
  id: string;
  authorId: string;
  authorName: string;
  authorAvatar: string;
  authorAvatarUrl?: string;
  role: string;
  content: string;
  images: string[]; // object paths (real) or data: URLs (local/optimistic)
  likes: number;
  likedBy: string[];
  commentsList: PostComment[];
  commentsCount?: number; // DB-driven count (real mode)
  time: string;
  createdAt?: string; // DB ISO timestamp (real mode)
}

interface FriendItem {
  id: string;
  name: string;
  username: string;
  role: string;
  avatar: string;
  avatarUrl?: string;
}

const LOCAL_STORAGE_FRIENDS_KEY = 'r1_school_friends_list_v2';
const LOCAL_STORAGE_POSTS_KEY = 'r1_school_posts_list_v2';

/**
 * Renders a post image. Sources can be:
 *  - data:/blob:/http(s): URLs (local preview or resolved) → used directly
 *  - bare object paths from community_posts.media_urls → resolved via a
 *    cached signed URL (one network round trip per path per session).
 */
function PostImage({ src, alt }: { src: string; alt: string }) {
  const [resolved, setResolved] = useState(src);
  const [maximized, setMaximized] = useState(false);
  useEffect(() => {
    if (src.startsWith('data:') || src.startsWith('blob:') || src.startsWith('http')) {
      setResolved(src);
      return;
    }
    let cancelled = false;
    social
      .getCachedCommunityImageUrl(src)
      .then((u) => {
        if (!cancelled) setResolved(u);
      })
      .catch((e) => console.error('[community:image] sign failed', e));
    return () => {
      cancelled = true;
    };
  }, [src]);

  return (
    <>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={resolved}
        alt={alt}
        onClick={() => setMaximized(true)}
        title="Click to maximize"
        className="w-full h-40 sm:h-48 rounded-xl object-cover border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 cursor-zoom-in transition-transform hover:scale-[1.01]"
      />
      <Lightbox src={maximized ? resolved : null} alt={alt} onClose={() => setMaximized(false)} />
    </>
  );
}

export default function CommunityPage() {
  const { user } = useAuth();
  const { openConversationWithUser, byRealtime } = useChat();
  const router = useRouter();

  const [activeTab, setActiveTab] = useState<'feed' | 'search' | 'invites' | 'friends'>('feed');

  // Search & Filter state
  const [searchQuery, setSearchQuery] = useState('');

  // Friends & Registered Users State
  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [registeredUsers, setRegisteredUsers] = useState<SocialProfile[]>([]);
  const [friendIds, setFriendIds] = useState<Set<string>>(new Set());
  const [requests, setRequests] = useState<SocialFriendRequest[]>([]);
  const [inviteNotice, setInviteNotice] = useState('');

  // Posts & Comments State
  const [posts, setPosts] = useState<Post[]>([]);
  const [postInput, setPostInput] = useState('');
  const [activeCommentPostId, setActiveCommentPostId] = useState<string | null>(null);
  const [commentInputs, setCommentInputs] = useState<{ [postId: string]: string }>({});
  const [feedLoading, setFeedLoading] = useState(false);
  const [feedError, setFeedError] = useState('');
  const [posting, setPosting] = useState(false);

  // Post images (≤ 20 MB each, max 4 per post)
  const [postImages, setPostImages] = useState<PostImage[]>([]);
  const [postImageError, setPostImageError] = useState('');
  const postImageInputRef = useRef<HTMLInputElement>(null);

  const addPostImages = (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setPostImageError('');
    const pending: File[] = [];
    for (const file of Array.from(files)) {
      const err = validateChatImage(file);
      if (err) {
        setPostImageError(err);
        continue;
      }
      pending.push(file);
    }
    pending.forEach((file) => {
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result !== 'string') return;
        setPostImages((prev) => {
          if (prev.length >= MAX_IMAGES_PER_MESSAGE) {
            setPostImageError(`Maximum ${MAX_IMAGES_PER_MESSAGE} images per post.`);
            return prev;
          }
          return [
            ...prev,
            { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, dataUrl: reader.result as string },
          ];
        });
      };
      reader.readAsDataURL(file);
    });
    if (postImageInputRef.current) postImageInputRef.current.value = '';
  };
  const activeCommentPostIdRef = useRef<string | null>(null);
  useEffect(() => {
    activeCommentPostIdRef.current = activeCommentPostId;
  }, [activeCommentPostId]);

  const myId = user?.id || '';
  const realMode = byRealtime && !!myId;

  const formatRelative = (iso: string): string => {
    const diff = Date.now() - new Date(iso).getTime();
    const mins = Math.floor(diff / 60000);
    if (mins < 1) return 'Just now';
    if (mins < 60) return `${mins}m ago`;
    const hrs = Math.floor(mins / 60);
    if (hrs < 24) return `${hrs}h ago`;
    const days = Math.floor(hrs / 24);
    if (days === 1) return 'Yesterday';
    if (days < 7) return `${days}d ago`;
    return new Date(iso).toLocaleDateString([], { month: 'short', day: 'numeric' });
  };

  const initialsOf = (name?: string): string =>
    name ? name.trim().split(/\s+/).slice(0, 2).map((s) => s[0]).join('').toUpperCase() : 'ME';

  // DB post row → UI Post shape
  const toPost = (p: SocialPost): Post => ({
    id: p.id,
    authorId: p.author_id,
    authorName: p.author_name || 'Student',
    authorAvatar: initialsOf(p.author_name),
    authorAvatarUrl: p.author_avatar || undefined,
    role: 'Student',
    content: p.content,
    images: p.media_urls && p.media_urls.length > 0 ? [...p.media_urls] : [],
    likes: p.likes_count ?? 0,
    likedBy: p.liked_by_me ? [myId] : [],
    commentsList: [],
    commentsCount: p.comments_count ?? 0,
    time: formatRelative(p.created_at),
    createdAt: p.created_at,
  });

  // ── Data loading ───────────────────────────────────────────────────────────

  const loadDbData = useCallback(async () => {
    if (!realMode) return;
    try {
      const [profiles, reqs, myFriends] = await Promise.all([
        social.getAllProfiles(),
        social.getFriendRequestsForUser(myId),
        social.getMyFriends(myId),
      ]);

      setRegisteredUsers(profiles);
      setRequests(reqs);

      // Real friends = mutual rows (accepted). The other side is the friend.
      const ids = new Set<string>();
      myFriends.forEach((f) => {
        const other = f.user_id === myId ? f.friend_id : f.user_id;
        if (other && other !== myId) ids.add(other);
      });
      setFriendIds(ids);

      const friendItems: FriendItem[] = Array.from(ids)
        .map((id) => {
          const p = profiles.find((pp) => pp.id === id);
          if (!p) return null;
          const name = p.display_name || p.username || 'Student';
          return {
            id: p.id,
            name,
            username: p.username,
            role: 'Student',
            avatar: name.slice(0, 2).toUpperCase(),
            avatarUrl: p.avatar_url || undefined,
          };
        })
        .filter(Boolean) as FriendItem[];
      setFriends(friendItems);
    } catch (e) {
      console.error('Failed to load social data:', e);
    }
  }, [realMode, myId]);

  const loadLocalData = useCallback(() => {
    try {
      const storedFriends = localStorage.getItem(LOCAL_STORAGE_FRIENDS_KEY);
      if (storedFriends) setFriends(JSON.parse(storedFriends));
      const allAccounts = getAllRegisteredAccounts();
      setRegisteredUsers(
        allAccounts.map((u: UserProfile): SocialProfile => ({
          id: u.id,
          display_name: u.displayName,
          username: u.username,
          bio: u.bio,
          avatar_url: u.avatarUrl || '',
          current_level: u.level,
          xp_total: u.xp,
        })),
      );
    } catch {
      /* ignore */
    }
  }, []);

  // Posts (kept local, demo content)
  const loadPosts = () => {
    try {
      const storedPosts = localStorage.getItem(LOCAL_STORAGE_POSTS_KEY);
      if (storedPosts) {
        setPosts(JSON.parse(storedPosts));
      } else {
        const defaultWelcomePost: Post = {
          id: 'welcome_1',
          authorId: 'system',
          authorName: 'R1 University Community',
          authorAvatar: 'R1',
          role: 'Announcement',
          content:
            'Welcome to the R1 University Community! 🚀 Search for classmates, send them a real invitation, and start private chat conversations.',
          likes: 5,
          likedBy: [],
          images: [],
          commentsList: [
            {
              id: 'c_welcome',
              authorName: 'R1 Tutor',
              authorAvatar: 'AI',
              content: 'Happy learning everyone! Ask questions or share your study updates here.',
              time: 'Just now',
            },
          ],
          time: 'Just now',
        };
        setPosts([defaultWelcomePost]);
        localStorage.setItem(LOCAL_STORAGE_POSTS_KEY, JSON.stringify([defaultWelcomePost]));
      }
    } catch (e) {
      console.error('Error loading community data:', e);
    }
  };

  useEffect(() => {
    if (realMode) {
      // REAL feed from Supabase
      let cancelled = false;
      setFeedLoading(true);
      setFeedError('');
      social
        .getCommunityFeed(myId)
        .then((rows) => {
          if (!cancelled) setPosts(rows.map(toPost));
        })
        .catch((e) => {
          console.error('Failed to load community feed:', e);
          if (!cancelled) setFeedError('Could not load the community feed. Check your connection.');
        })
        .finally(() => {
          if (!cancelled) setFeedLoading(false);
        });
      return () => {
        cancelled = true;
      };
    }
    // Local demo feed (localStorage)
    loadPosts();
  }, [realMode, myId]);

  useEffect(() => {
    if (realMode) {
      loadDbData();
    } else {
      loadLocalData();
    }
  }, [realMode, loadDbData, myId]);

  // Live invitations: reload whenever something changes
  useEffect(() => {
    if (!realMode) return;
    const channel = social.subscribeToFriendRequests(myId, loadDbData);
    return () => {
      channel.unsubscribe();
    };
  }, [realMode, myId, loadDbData]);

  // ── LIVE community feed: new posts, comment flips, like flips ──────────────
  const loadCommentsFor = useCallback(
    async (postId: string) => {
      try {
        const rows = await social.getPostComments(postId, myId);
        setPosts((prev) =>
          prev.map((p) =>
            p.id !== postId
              ? p
              : {
                  ...p,
                  commentsList: rows.map((r: SocialComment) => ({
                    id: r.id,
                    authorId: r.author_id,
                    authorName: r.author_name || 'Student',
                    authorAvatar: r.author_name ? initialsOf(r.author_name) : 'ME',
                    authorAvatarUrl: r.author_avatar || undefined,
                    content: r.content,
                    time: formatRelative(r.created_at),
                  })),
                  commentsCount: Math.max(rows.length, p.commentsCount ?? 0),
                }
          )
        );
      } catch (e) {
        console.error('Failed to load comments:', e);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [myId],
  );

  // Persisted like the rest; local = localStorage, real = DB insert.
  const submitComment = useCallback(
    async (postId: string, text: string) => {
      const optimistic: PostComment = {
        id: `tmp_comment_${Date.now()}`,
        authorId: myId,
        authorName: user?.displayName || 'Student',
        authorAvatar: user?.displayName ? user.displayName.slice(0, 2).toUpperCase() : 'ME',
        authorAvatarUrl: user?.avatarUrl || undefined,
        content: text,
        time: 'Just now',
      };
      if (!realMode) {
        const updated = posts.map((p) =>
          p.id === postId
            ? { ...p, commentsList: [...(p.commentsList || []), optimistic] }
            : p
        );
        setPosts(updated);
        localStorage.setItem(LOCAL_STORAGE_POSTS_KEY, JSON.stringify(updated));
        return;
      }
      setPosts((prev) =>
        prev.map((p) =>
          p.id === postId
            ? {
                ...p,
                commentsList: [...(p.commentsList || []), optimistic],
                commentsCount: Math.max(1, (p.commentsCount ?? 0) + 1),
              }
            : p
        )
      );
      try {
        await social.createPostComment(myId, postId, text);
        // Re-fetch so the optimistic stub is replaced by the real rows.
        loadCommentsFor(postId);
      } catch (e) {
        console.error('Comment failed:', e);
        setFeedError('Your comment failed to post. Try again.');
        loadCommentsFor(postId);
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [posts, realMode, myId],
  );

  useEffect(() => {
    if (!realMode) return;
    const channel = social.subscribeToCommunityFeed((ev) => {
      if (ev.table === 'community_posts') {
        if (ev.eventType === 'INSERT') {
          // Own posts already come from the composer; peers' arrive here.
          if (ev.new?.author_id === myId) return;
          setPosts((prev) =>
            prev.some((p) => p.id === ev.new.id) ? prev : [toPost(ev.new as SocialPost), ...prev]
          );
        } else if (ev.eventType === 'DELETE') {
          setPosts((prev) => prev.filter((p) => p.id !== ev.old?.id));
        } else if (ev.eventType === 'UPDATE') {
          setPosts((prev) =>
            prev.map((p) =>
              p.id === ev.new?.id
                ? { ...p, likes: ev.new.likes_count ?? p.likes, commentsCount: ev.new.comments_count ?? p.commentsCount, content: ev.new.content ?? p.content }
                : p
            )
          );
        }
        return;
      }
      if (ev.table === 'likes') {
        // Skip own flips — the optimistic toggle already updated the count.
        if (ev.new?.user_id === myId || ev.old?.user_id === myId) return;
        const postId = ev.new?.post_id ?? ev.old?.post_id;
        const delta = ev.eventType === 'INSERT' ? 1 : -1;
        if (postId) {
          setPosts((prev) =>
            prev.map((p) => (p.id === postId ? { ...p, likes: Math.max(0, p.likes + delta) } : p))
          );
        }
        return;
      }
      if (ev.table === 'comments') {
        const postId = ev.new?.post_id ?? ev.old?.post_id;
        if (!postId) return;
        if (ev.new?.author_id === myId || ev.old?.author_id === myId) return;
        if (ev.eventType === 'INSERT') {
          setPosts((prev) =>
            prev.map((p) =>
              p.id === postId
                ? { ...p, commentsCount: Math.max(1, (p.commentsCount ?? (p.commentsList?.length || 0)) + 1) }
                : p
            )
          );
        } else if (ev.eventType === 'DELETE') {
          setPosts((prev) =>
            prev.map((p) =>
              p.id === postId
                ? { ...p, commentsCount: Math.max(0, (p.commentsCount ?? 1) - 1) }
                : p
            )
          );
        }
        // Keep an open thread fresh with the author names.
        if (activeCommentPostIdRef.current === postId) loadCommentsFor(postId);
      }
    });
    return () => {
      channel.unsubscribe();
    };
  }, [realMode, myId, loadCommentsFor]);

  // Refresh the user directory when the Search tab is opened or the window is
  // focused again, so profiles repaired by the server/sign-in are picked up live.
  useEffect(() => {
    if (!realMode) return;
    if (activeTab === 'search') loadDbData();
    const onFocus = () => loadDbData();
    window.addEventListener('focus', onFocus);
    const interval = window.setInterval(() => {
      if (activeTab === 'search') loadDbData();
    }, 30000);
    return () => {
      window.removeEventListener('focus', onFocus);
      window.clearInterval(interval);
    };
  }, [realMode, activeTab, loadDbData]);

  const saveFriends = (newFriends: FriendItem[]) => {
    setFriends(newFriends);
    localStorage.setItem(LOCAL_STORAGE_FRIENDS_KEY, JSON.stringify(newFriends));
  };

  // ─── Real invitations ──────────────────────────────────────────────────────

  const handleSendInvite = async (targetUser: SocialProfile) => {
    if (!realMode) return;
    try {
      await social.sendFriendRequest(myId, targetUser.id);
      setInviteNotice(`Invitation sent to ${targetUser.display_name}!`);
      setTimeout(() => setInviteNotice(''), 4000);
      loadDbData();
    } catch (e) {
      console.error(e);
      setInviteNotice('Could not send the invitation. Please try again.');
      setTimeout(() => setInviteNotice(''), 4000);
    }
  };

  const handleRespondInvite = async (requestId: string, status: 'accepted' | 'rejected') => {
    try {
      await social.respondToFriendRequest(requestId, status);
      if (status === 'accepted') {
        setInviteNotice('Request accepted - you are now friends!');
      }
      setTimeout(() => setInviteNotice(''), 4000);
      loadDbData();
    } catch (e) {
      console.error(e);
    }
  };

  const handleRemoveFriend = async (friendId: string) => {
    try {
      if (realMode) {
        await social.removeFriend(myId, friendId);
        loadDbData();
      } else {
        saveFriends(friends.filter((f) => f.id !== friendId));
      }
    } catch (e) {
      console.error(e);
    }
  };

  // Local (offline) friend adders
  const handleAddFriend = (friend: FriendItem) => {
    if (!friends.some((f) => f.id === friend.id || f.username === friend.username)) {
      saveFriends([...friends, friend]);
    }
  };

  const handleAddCustomFriend = (nameOrUsername: string) => {
    if (!nameOrUsername.trim()) return;
    const clean = nameOrUsername.trim();
    const initials = clean.slice(0, 2).toUpperCase();
    const newFriend: FriendItem = {
      id: `friend_${Date.now()}`,
      name: clean,
      username: clean.toLowerCase().replace(/\s+/g, '_'),
      role: 'Student',
      avatar: initials,
    };
    handleAddFriend(newFriend);
    setSearchQuery('');
  };

  // In real mode, "Add by name/email" can only invite REAL registered users
  const handleInviteByNameOrEmail = (query: string) => {
    if (!realMode) {
      handleAddCustomFriend(query);
      return;
    }
    const q = query.toLowerCase();
    const match = registeredUsers.find(
      (u) =>
        u.display_name.toLowerCase() === q ||
        u.username.toLowerCase() === q,
    );
    if (match) {
      handleSendInvite(match);
      setSearchQuery('');
    } else {
      setInviteNotice('No registered user found with that name or username.');
      setTimeout(() => setInviteNotice(''), 4000);
    }
  };

  const handleOpenChatWithUser = async (name: string, avatar: string, id?: string) => {
    if (!id) return;
    try {
      // Shared DM flow: create/get the room, make it the active conversation.
      const roomId = await openConversationWithUser(id, name, avatar);
      // Carry the room id through the URL so the selection survives ANY
      // navigation (client push, reload, direct link) - the chat page opens it.
      router.push(`/chat?room=${roomId}`);
    } catch (e) {
      // Surface the ORIGINAL error verbatim (Supabase status/code/message) so
      // the real cause is visible — never hide it behind a generic message.
      const real = (e as Error)?.message || String(e);
      console.error('Failed to open direct chat:', e);
      setInviteNotice(real);
      setTimeout(() => setInviteNotice(''), 6000);
    }
  };

  const getInitials = (name: string) => {
    const parts = name.trim().split(' ');
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return name.slice(0, 2).toUpperCase();
  };

  // Real-mode status for a given user id
  const relationStatus = (userId: string): 'me' | 'friend' | 'sent' | 'received' | 'none' => {
    if (!realMode) return 'none';
    if (userId === myId) return 'me';
    if (friendIds.has(userId)) return 'friend';
    const incoming = requests.find(
      (r) => r.receiver_id === myId && r.sender_id === userId && r.status === 'pending',
    );
    if (incoming) return 'received';
    const outgoing = requests.find(
      (r) => r.sender_id === myId && r.receiver_id === userId && r.status === 'pending',
    );
    if (outgoing) return 'sent';
    return 'none';
  };

  const incomingRequests = requests.filter((r) => r.receiver_id === myId && r.status === 'pending');
  const outgoingRequests = requests.filter((r) => r.sender_id === myId && r.status === 'pending');

  // Filter accounts for search
  const searchedRegisteredUsers = registeredUsers.filter((u) => {
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      (u.display_name || '').toLowerCase().includes(q) ||
      (u.username || '').toLowerCase().includes(q)
    );
  });

  const profileName = (p: SocialProfile | undefined) =>
    p?.display_name || p?.username || 'Student';

  return (
    <div className="max-w-4xl mx-auto space-y-6 md:space-y-8 md:pb-12">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold text-slate-900 dark:text-slate-100 tracking-tight">
            Community Hub
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Connect with registered users, send real invitations, chat directly, and participate in discussions.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 sm:gap-3">
          <Badge variant="secondary" className="text-xs gap-1.5 py-1 px-3 dark:bg-slate-800 dark:text-slate-300">
            <Users className="h-3.5 w-3.5 text-primary" /> {friends.length} Friends
          </Badge>
          {incomingRequests.length > 0 && (
            <Badge variant="destructive" className="text-xs gap-1.5 py-1 px-3">
              <Inbox className="h-3.5 w-3.5" /> {incomingRequests.length} New Invites
            </Badge>
          )}
          <Badge variant="default" className="text-xs gap-1.5 py-1 px-3">
            <TrendingUp className="h-3.5 w-3.5" /> {posts.length} Posts
          </Badge>
        </div>
      </div>

      {inviteNotice && (
        <div className="rounded-xl border border-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 dark:border-emerald-900 px-4 py-3 text-xs font-semibold text-emerald-700 dark:text-emerald-300 animate-in fade-in">
          {inviteNotice}
        </div>
      )}

      {/* Navigation Tabs */}
      <div className="flex items-center gap-2 border-b border-slate-200 dark:border-slate-800 pb-3 flex-wrap">
        <button
          onClick={() => setActiveTab('feed')}
          className={cn(
            'px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2',
            activeTab === 'feed'
              ? 'bg-primary text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          )}
        >
          <TrendingUp className="h-4 w-4" /> Community Feed
        </button>
        <button
          onClick={() => setActiveTab('search')}
          className={cn(
            'px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2',
            activeTab === 'search'
              ? 'bg-primary text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          )}
        >
          <Search className="h-4 w-4" /> Search Users ({registeredUsers.length})
        </button>
        <button
          onClick={() => setActiveTab('invites')}
          className={cn(
            'px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2 relative',
            activeTab === 'invites'
              ? 'bg-primary text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          )}
        >
          <Inbox className="h-4 w-4" /> Invitations
          {incomingRequests.length > 0 && (
            <span className="ml-1 bg-amber-400 text-slate-900 text-[10px] px-1.5 py-0.2 rounded-full font-extrabold">
              {incomingRequests.length}
            </span>
          )}
        </button>
        <button
          onClick={() => setActiveTab('friends')}
          className={cn(
            'px-4 py-2.5 rounded-xl text-xs font-bold transition-all flex items-center gap-2',
            activeTab === 'friends'
              ? 'bg-primary text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800'
          )}
        >
          <Users className="h-4 w-4" /> My Friends
          {friends.length > 0 && (
            <span className="ml-1 bg-amber-400 text-slate-900 text-[10px] px-1.5 py-0.2 rounded-full font-extrabold">
              {friends.length}
            </span>
          )}
        </button>
      </div>

      {/* ════════════ FEED TAB ════════════ */}
      {activeTab === 'feed' && (
        <div className="space-y-6">
          {/* Post Composer */}
          <Card className="p-4 md:p-5 dark:bg-slate-900 dark:border-slate-800">
            <div className="flex flex-col md:flex-row gap-3">
              <div className="flex md:flex-col items-center gap-3 shrink-0 self-start md:self-auto">
                <div className="h-10 w-10 rounded-full bg-primary text-white font-bold text-sm flex items-center justify-center flex-shrink-0">
                  {user?.displayName ? getInitials(user.displayName) : 'US'}
                </div>
                <p className="md:hidden text-xs text-slate-400 font-medium min-w-0 truncate">
                  Posting as{' '}
                  <span className="font-semibold text-slate-700 dark:text-slate-300">
                    {user?.displayName || 'Student'}
                  </span>
                </p>
              </div>
              <div className="flex-1 min-w-0 space-y-3">
                <textarea
                  value={postInput}
                  onChange={(e) => setPostInput(e.target.value)}
                  placeholder="Share a question, study tip, or announcement with your community..."
                  className="w-full rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800 px-4 py-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 dark:placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent resize-none h-24 transition-all"
                />

                {/* Image attachments (≤ 20 MB each, max 4 per post) */}
                {postImages.length > 0 && (
                  <div className="flex flex-wrap items-center gap-2">
                    {postImages.map((img) => (
                      <div key={img.id} className="relative group/att">
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img
                          src={img.dataUrl}
                          alt="Attachment preview"
                          className="h-14 w-14 rounded-lg object-cover border border-slate-200 dark:border-slate-700"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            setPostImages((prev) => prev.filter((i) => i.id !== img.id))
                          }
                          className="absolute -top-2 -right-2 h-6 w-6 rounded-full bg-slate-900/80 text-white flex items-center justify-center hover:bg-red-600 transition-colors"
                          title="Remove image"
                          aria-label="Remove image"
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    ))}
                    <span className="text-[10px] text-slate-400 font-medium">
                      {postImages.length}/{MAX_IMAGES_PER_MESSAGE} images • each under 20 MB
                    </span>
                  </div>
                )}
                {postImageError && (
                  <p className="text-[10px] text-red-500 font-medium flex items-center gap-1">
                    <AlertCircle className="h-3 w-3" /> {postImageError}
                  </p>
                )}

                <div className="flex items-center justify-between flex-wrap gap-x-2.5 gap-y-3">
                  <div className="flex items-center gap-3 min-w-0">
                    <p className="hidden md:block text-xs text-slate-400 font-medium">
                      Posting as{' '}
                      <span className="font-semibold text-slate-700 dark:text-slate-300">
                        {user?.displayName || 'Student'}
                      </span>
                    </p>
                    <input
                      ref={postImageInputRef}
                      type="file"
                      accept="image/*"
                      multiple
                      hidden
                      onChange={(e) => addPostImages(e.target.files)}
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => postImageInputRef.current?.click()}
                      disabled={posting || postImages.length >= MAX_IMAGES_PER_MESSAGE}
                      className="gap-1.5 text-xs px-3 h-8 dark:border-slate-700 dark:text-slate-300"
                      title="Add images (max 4, each under 20 MB)"
                    >
                      <ImagePlus className="h-3.5 w-3.5" /> {postImages.length > 0 ? `${postImages.length} image${postImages.length > 1 ? 's' : ''}` : 'Add Images'}
                    </Button>
                  </div>
                  <Button
                    onClick={() => {
                      const text = postInput.trim();
                      if (!text || posting) return;
                      if (!realMode) {
                        const newPost: Post = {
                          id: `post_${Date.now()}`,
                          authorId: user?.id || 'me',
                          authorName: user?.displayName || 'Student',
                          authorAvatar: user?.displayName
                            ? user.displayName.slice(0, 2).toUpperCase()
                            : 'ME',
                          role: 'Student',
                          content: text,
                          images: postImages.map((i) => i.dataUrl),
                          likes: 0,
                          likedBy: [],
                          commentsList: [],
                          time: 'Just now',
                        };
                        const updated = [newPost, ...posts];
                        setPosts(updated);
                        localStorage.setItem(LOCAL_STORAGE_POSTS_KEY, JSON.stringify(updated));
                        setPostInput('');
                        setPostImages([]);
                        return;
                      }
                      // REAL post: optimistic + persist
                      const optimisticPost: Post = {
                        id: `tmp_post_${Date.now()}`,
                        authorId: myId,
                        authorName: user?.displayName || 'Student',
                        authorAvatar: user?.displayName
                          ? user.displayName.slice(0, 2).toUpperCase()
                          : 'ME',
                        role: 'Student',
                        content: text,
                        images: postImages.map((i) => i.dataUrl),
                        likes: 0,
                        likedBy: [],
                        commentsList: [],
                        commentsCount: 0,
                        time: 'Just now',
                      };
                      const stagedImages = [...postImages];
                      setPosts((prev) => [optimisticPost, ...prev]);
                      setPostInput('');
                      setPostImages([]);
                      setPosting(true);
                      setFeedError('');
                      (async () => {
                        let mediaUrls: string[] = [];
                        try {
                          if (stagedImages.length > 0) {
                            const results = await Promise.all(
                              stagedImages.map(async (img) => {
                                try {
                                  // Convert the data: URL to a Blob WITHOUT fetch —
                                  // fetch on data: URLs is blocked by the app's
                                  // CSP (connect-src), which refused the upload.
                                  const meta = img.dataUrl.slice(0, img.dataUrl.indexOf(','));
                                  const mime =
                                    meta.match(/^data:([^;]+)/)?.[1] ||
                                    'application/octet-stream';
                                  const binary = atob(
                                    img.dataUrl.slice(img.dataUrl.indexOf(',') + 1),
                                  );
                                  const bytes = new Uint8Array(binary.length);
                                  for (let i = 0; i < binary.length; i += 1) {
                                    bytes[i] = binary.charCodeAt(i);
                                  }
                                  const blob = new Blob([bytes], { type: mime });
                                  return { ok: true as const, path: await social.uploadCommunityImage(myId, blob) };
                                } catch (err) {
                                  console.error('[community:image] upload failed', err);
                                  return { ok: false as const, path: '' };
                                }
                              }),
                            );
                            const failed = results.filter((r) => !r.ok).length;
                            if (failed > 0) throw new Error(`Failed ${failed} image upload(s)`);
                            mediaUrls = results.map((r) => r.path);
                          }
                          const row = await social.createCommunityPost(
                            myId,
                            text,
                            mediaUrls.length > 0 ? mediaUrls : undefined,
                          );
                          const committed = toPost(row);
                          setPosts((prev) => [
                            committed,
                            ...prev.filter((p) => p.id !== optimisticPost.id),
                          ]);
                        } catch (e) {
                          console.error('Failed to create post:', e);
                          setFeedError('Your post failed to publish. Try again.');
                          setPostImages((prev) => {
                            const seen = new Set(prev.map((p) => p.id));
                            return [
                              ...prev,
                              ...stagedImages.filter((i) => !seen.has(i.id)),
                            ];
                          });
                          setPosts((prev) => prev.filter((p) => p.id !== optimisticPost.id));
                          setPostInput(text);
                        } finally {
                          setPosting(false);
                        }
                      })();
                    }}
                    disabled={!postInput.trim() || posting}
                    size="sm"
                    className="gap-1.5 text-xs font-semibold px-5 shrink-0"
                  >
                    <Send className="h-3.5 w-3.5" />{' '}
                    {posting ? (
                      'Posting…'
                    ) : (
                      <>
                        <span className="md:hidden">Post</span>
                        <span className="hidden md:inline">Post Announcement</span>
                      </>
                    )}
                  </Button>
                </div>
              </div>
            </div>
          </Card>

          {/* Posts Feed */}
          <div className="space-y-4">
            {feedLoading && (
              <div className="flex items-center justify-center py-10 text-xs text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin mr-2" /> Loading community feed…
              </div>
            )}
            {feedError && (
              <div className="flex items-center justify-between gap-3 p-4 rounded-2xl bg-red-50 dark:bg-red-950/60 border border-red-100 dark:border-red-900/60 text-xs text-red-600 dark:text-red-400">
                <span className="flex items-center gap-1.5">
                  <AlertCircle className="h-3.5 w-3.5" /> {feedError}
                </span>
                <button
                  onClick={() => {
                    setFeedLoading(true);
                    setFeedError('');
                    social
                      .getCommunityFeed(myId)
                      .then((rows) => setPosts(rows.map(toPost)))
                      .catch(() => setFeedError('Could not load the community feed.'))
                      .finally(() => setFeedLoading(false));
                  }}
                  className="flex items-center gap-1 font-semibold hover:underline"
                >
                  <RotateCw className="h-3 w-3" /> Retry
                </button>
              </div>
            )}
            {!feedLoading && posts.length === 0 && (
              <div className="text-center py-14 space-y-2">
                <div className="h-12 w-12 rounded-2xl bg-blue-50 dark:bg-blue-950 border border-blue-100 dark:border-blue-900 flex items-center justify-center mx-auto">
                  <MessageSquare className="h-6 w-6 text-primary dark:text-blue-400" />
                </div>
                <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
                  No posts yet
                </p>
                <p className="text-xs text-slate-400">
                  Be the first to share something with your community!
                </p>
              </div>
            )}
            {posts.map((post) => {
              const currentUserId = user?.id || 'current_user';
              const isLiked = (post.likedBy || []).includes(currentUserId);
              const comments = post.commentsList || [];
              const isCommentsOpen = activeCommentPostId === post.id;
              const commentCount = post.commentsCount ?? comments.length;

              return (
                <Card key={post.id} className="p-4 md:p-6 space-y-4 dark:bg-slate-900 dark:border-slate-800">
                  <div className="flex items-center justify-between">
<div className="flex flex-wrap items-center gap-3">
                      <UserAvatar
                        src={post.authorAvatarUrl}
                        name={post.authorName}
                        size="md"
                        className="rounded-full border border-blue-200 dark:border-blue-900"
                        fallbackClassName="bg-blue-100 text-primary dark:bg-blue-950 dark:text-blue-400 border-blue-200 dark:border-blue-900"
                      />
                      <div>
                        <p className="font-semibold text-slate-900 dark:text-slate-100 text-sm">
                          {post.authorName}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {post.role} • {post.time}
                        </p>
                      </div>
                    </div>
                    {post.authorId === currentUserId && (
                      <button
                        type="button"
                        onClick={() => {
                          const snapshot = posts;
                          const updated = posts.filter((p) => p.id !== post.id);
                          setPosts(updated);
                          if (!realMode) {
                            localStorage.setItem(LOCAL_STORAGE_POSTS_KEY, JSON.stringify(updated));
                            return;
                          }
                          social
                            .deleteCommunityPost(post.id)
                            .then(() => {
                              // Cleanup attached media (best-effort; paths only)
                              (post.images || [])
                                .filter((img) => !img.startsWith('data:'))
                                .forEach((img) => {
                                  social.deleteCommunityImage(img).catch(() => {});
                                });
                            })
                            .catch((e: unknown) => {
                              console.error('Post delete failed:', e);
                              setPosts(snapshot); // roll back the optimistic removal
                            });
                        }}
                        className="-m-1 text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors p-2 rounded-lg"
                        title="Delete post"
                        aria-label="Delete post"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    )}
                  </div>

                  <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed whitespace-pre-line">
                    {post.content}
                  </p>

                  {post.images && post.images.length > 0 && (
                    <div
                      className={cn(
                        'grid gap-2',
                        post.images.length === 1
                          ? 'grid-cols-1'
                          : post.images.length === 2
                            ? 'grid-cols-2'
                            : 'grid-cols-2 sm:grid-cols-3',
                      )}
                    >
                      {post.images.map((img, i) => (
                        <PostImage key={i} src={img} alt={`Image ${i + 1} from ${post.authorName}`} />
                      ))}
                    </div>
                  )}

                  <div className="flex items-center gap-4 sm:gap-6 pt-3 border-t border-slate-100 dark:border-slate-800">
                    <button
                      onClick={() => {
                        // optimistic toggle + persist (local) or RPC (real)
                        const snapshot = posts;
                        const updated = posts.map((p) => {
                          if (p.id === post.id) {
                            const likedBy = p.likedBy || [];
                            const likeActive = likedBy.includes(currentUserId);
                            const nextLikedBy = likeActive
                              ? likedBy.filter((id) => id !== currentUserId)
                              : [...likedBy, currentUserId];
                            return {
                              ...p,
                              likes: likeActive ? Math.max(0, p.likes - 1) : p.likes + 1,
                              likedBy: nextLikedBy,
                            };
                          }
                          return p;
                        });
                        setPosts(updated);
                        if (!realMode) {
                          localStorage.setItem(LOCAL_STORAGE_POSTS_KEY, JSON.stringify(updated));
                          return;
                        }
                        social.togglePostLike(post.id).catch((e) => {
                          console.error('Like toggle failed:', e);
                          setPosts(snapshot); // roll back the optimistic flip
                        });
                      }}
                      className={cn(
                        '-my-2.5 flex items-center gap-1.5 rounded-lg py-2.5 pr-2 text-xs font-semibold transition-colors',
                        isLiked
                          ? 'text-red-500'
                          : 'text-slate-500 dark:text-slate-400 hover:text-red-500'
                      )}
                    >
                      <Heart
                        className={cn(
                          'h-4 w-4 transition-transform active:scale-125',
                          isLiked && 'fill-red-500 text-red-500'
                        )}
                      />
                      <span>{post.likes} Likes</span>
                    </button>

                    <button
                      onClick={() => {
                        const willOpen = !isCommentsOpen;
                        setActiveCommentPostId(willOpen ? post.id : null);
                        if (willOpen && realMode && comments.length === 0) {
                          loadCommentsFor(post.id);
                        }
                      }}
                      className="-my-2.5 flex items-center gap-1.5 rounded-lg py-2.5 pr-2 text-xs font-semibold text-slate-500 dark:text-slate-400 hover:text-primary transition-colors"
                    >
                      <MessageCircle className="h-4 w-4" />
                      <span>{commentCount} Comments</span>
                    </button>
                  </div>

                  {isCommentsOpen && (
                    <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-4 animate-in fade-in duration-200">
                      {comments.length > 0 ? (
                        <div className="space-y-3 pl-2 border-l-2 border-slate-100 dark:border-slate-800">
                          {comments.map((cm) => (
                            <div key={cm.id} className="flex gap-2.5 items-start text-xs">
                              <UserAvatar
                                src={cm.authorAvatarUrl}
                                name={cm.authorName}
                                size="xs"
                                className="rounded-full border border-slate-200 dark:border-slate-700"
                              />
                              <div className="bg-slate-50 dark:bg-slate-800 p-3 rounded-2xl flex-1 space-y-1">
<div className="flex items-center justify-between gap-3 flex-wrap">
                                  <span className="font-bold text-slate-900 dark:text-slate-100">
                                    {cm.authorName}
                                  </span>
                                  <span className="flex items-center gap-2">
                                    <span className="text-[10px] text-slate-400">{cm.time}</span>
                                    {cm.authorId === currentUserId && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          const snapshot = posts;
                                          const updated = posts.map((p) =>
                                            p.id === post.id
                                              ? {
                                                  ...p,
                                                  commentsList: (p.commentsList || []).filter(
                                                    (c) => c.id !== cm.id
                                                  ),
                                                  commentsCount: Math.max(
                                                    0,
                                                    (p.commentsCount ?? (p.commentsList?.length || 0)) - 1
                                                  ),
                                                }
                                              : p
                                          );
                                          setPosts(updated);
                                          if (!realMode) {
                                            localStorage.setItem(
                                              LOCAL_STORAGE_POSTS_KEY,
                                              JSON.stringify(updated)
                                            );
                                            return;
                                          }
                                          social.deleteCommunityComment(cm.id).catch((e: unknown) => {
                                            console.error('Comment delete failed:', e);
                                            loadCommentsFor(post.id);
                                          });
                                        }}
                                        className="-m-1.5 text-slate-400 hover:text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40 transition-colors p-1.5 rounded-md"
                                        title="Delete comment"
                                        aria-label="Delete comment"
                                      >
                                        <Trash2 className="h-3.5 w-3.5" />
                                      </button>
                                    )}
                                  </span>
                                </div>
                                <p className="text-slate-700 dark:text-slate-300 leading-normal">
                                  {cm.content}
                                </p>
                              </div>
                            </div>
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-slate-400 italic">
                          No comments yet. Be the first to comment!
                        </p>
                      )}

                      <div className="flex items-center gap-2 pt-1">
                        <Input
                          placeholder="Write a comment..."
                          value={commentInputs[post.id] || ''}
                          onChange={(e) =>
                            setCommentInputs({ ...commentInputs, [post.id]: e.target.value })
                          }
                          onKeyDown={(e) => {
                            if (e.key !== 'Enter') return;
                            const text = commentInputs[post.id]?.trim();
                            if (!text) return;
                            setCommentInputs((prev) => ({ ...prev, [post.id]: '' }));
                            submitComment(post.id, text);
                          }}
                          className="h-10 text-xs bg-slate-50 dark:bg-slate-800 dark:border-slate-700"
                        />
                        <Button
                          size="sm"
                          onClick={() => {
                            const text = commentInputs[post.id]?.trim();
                            if (!text) return;
                            setCommentInputs((prev) => ({ ...prev, [post.id]: '' }));
                            submitComment(post.id, text);
                          }}
                          disabled={!commentInputs[post.id]?.trim()}
                          className="h-10 text-xs font-semibold px-4 shrink-0"
                        >
                          Comment
                        </Button>
                      </div>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        </div>
      )}

      {/* ════════════ SEARCH USERS TAB (REAL USERS) ════════════ */}
      {activeTab === 'search' && (
        <div className="space-y-6">
          <Card className="p-4 dark:bg-slate-900 dark:border-slate-800">
            <div className="flex gap-2">
              <div className="relative flex-1">
                <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                <Input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by name, username (@username), or email..."
                  className="pl-10 h-11 bg-slate-50 dark:bg-slate-800 dark:border-slate-700 text-sm"
                />
              </div>
              {searchQuery.trim() && (
                <Button
                  onClick={() => handleInviteByNameOrEmail(searchQuery)}
                  className="h-11 font-semibold text-xs gap-1.5 px-4 min-w-0 shrink"
                >
                  <UserPlus className="h-4 w-4 shrink-0" />
                  <span className="truncate max-w-[8rem] md:max-w-none md:whitespace-normal md:overflow-visible">
                    Invite "{searchQuery.trim()}"
                  </span>
                </Button>
              )}
            </div>
            {realMode && (
              <p className="text-[10px] text-slate-400 mt-2">
                Live list of every registered account. Invitation requests are sent and answered in real time.
              </p>
            )}
          </Card>

          {searchedRegisteredUsers.length > 0 ? (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {searchedRegisteredUsers.map((regUser) => {
                const isMe = realMode
                  ? regUser.id === myId
                  : regUser.id === user?.id;
                const initials = getInitials(profileName(regUser));
                const status = realMode ? relationStatus(regUser.id) : 'none';
                const isFriendLocal =
                  !realMode &&
                  friends.some(
                    (f) => f.id === regUser.id || f.username === regUser.username,
                  );

                return (
                  <Card
                    key={regUser.id}
                    className="p-5 flex items-start gap-4 dark:bg-slate-900 dark:border-slate-800 hover:shadow-card transition-all"
                  >
                    <div className="h-12 w-12 rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white font-bold text-base flex items-center justify-center shrink-0 shadow-sm">
                      {initials}
                    </div>

                    <div className="flex-1 min-w-0 space-y-1">
                      <div className="flex items-center justify-between">
                        <h4 className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate flex items-center gap-2">
                          {profileName(regUser)}
                          {isMe && <Badge variant="secondary" className="text-[9px]">You</Badge>}
                        </h4>
                      </div>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        @{regUser.username || ''}
                      </p>

                      <div className="pt-3 flex items-center gap-2">
                        {isMe ? (
                          <Badge variant="outline" className="text-xs">Current Active Account</Badge>
                        ) : (
                          <>
                            {status === 'friend' && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 text-xs gap-1.5 text-emerald-600 border-emerald-200 bg-emerald-50 dark:bg-emerald-950/40 dark:border-emerald-900 dark:text-emerald-300 font-semibold cursor-default"
                              >
                                <UserCheck className="h-3.5 w-3.5" /> Friend
                              </Button>
                            )}
                            {status === 'received' && (
                              <>
                                <Button
                                  size="sm"
                                  onClick={() => {
                                    const req = requests.find(
                                      (r) =>
                                        r.sender_id === regUser.id &&
                                        r.receiver_id === myId &&
                                        r.status === 'pending'
                                    );
                                    if (req) handleRespondInvite(req.id, 'accepted');
                                  }}
                                  className="h-8 text-xs gap-1.5 font-semibold bg-emerald-600 hover:bg-emerald-700 text-white"
                                >
                                  <Check className="h-3.5 w-3.5" /> Accept
                                </Button>
                                <Button
                                  size="sm"
                                  variant="outline"
                                  onClick={() => {
                                    const req = requests.find(
                                      (r) =>
                                        r.sender_id === regUser.id &&
                                        r.receiver_id === myId &&
                                        r.status === 'pending'
                                    );
                                    if (req) handleRespondInvite(req.id, 'rejected');
                                  }}
                                  className="h-8 text-xs gap-1.5 text-red-500 border-red-200 dark:border-red-900"
                                >
                                  <X className="h-3.5 w-3.5" /> Decline
                                </Button>
                              </>
                            )}
                            {status === 'sent' && (
                              <Button
                                size="sm"
                                variant="outline"
                                className="h-8 text-xs gap-1.5 text-amber-600 border-amber-200 bg-amber-50 dark:bg-amber-950/40 dark:border-amber-900 dark:text-amber-300 font-semibold cursor-default"
                              >
                                <Clock className="h-3.5 w-3.5" /> Invitation Sent
                              </Button>
                            )}
                            {status === 'none' && !isFriendLocal && realMode && (
                              <Button
                                size="sm"
                                onClick={() => handleSendInvite(regUser)}
                                className="h-8 text-xs gap-1.5 font-semibold"
                              >
                                <UserPlus className="h-3.5 w-3.5" /> Send Invitation
                              </Button>
                            )}
                            {!realMode && !isFriendLocal && (
                              <Button
                                size="sm"
                                onClick={() =>
                                  handleAddFriend({
                                    id: regUser.id,
                                    name: profileName(regUser),
                                    username: regUser.username,
                                    role: 'Student',
                                    avatar: initials,
                                  })
                                }
                                className="h-8 text-xs gap-1.5 font-semibold"
                              >
                                <UserPlus className="h-3.5 w-3.5" /> Add Friend
                              </Button>
                            )}

                            <Button
                              size="sm"
                              onClick={() =>
                                handleOpenChatWithUser(profileName(regUser), initials, regUser.id)
                              }
                              className="h-8 text-xs gap-1.5 font-semibold bg-indigo-600 hover:bg-indigo-700 text-white"
                            >
                              <MessageSquare className="h-3.5 w-3.5" /> Direct Message
                            </Button>
                          </>
                        )}
                      </div>
                    </div>
                  </Card>
                );
              })}
            </div>
          ) : (
            <Card className="p-8 text-center space-y-3 dark:bg-slate-900 dark:border-slate-800">
              <User className="h-10 w-10 text-slate-400 mx-auto" />
              <div className="space-y-1">
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100">
                  {searchQuery.trim()
                    ? `No registered user matches "${searchQuery}"`
                    : 'Search or invite real students'}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-md mx-auto">
                  {realMode
                    ? 'Every student who created a real account appears here. Send them an invitation with one click!'
                    : 'Type any name or email in the search bar above and click "Invite".'}
                </p>
              </div>
            </Card>
          )}
        </div>
      )}

      {/* ════════════ INVITATIONS TAB (REAL) ════════════ */}
      {activeTab === 'invites' && (
        <div className="space-y-8">
          {/* Incoming */}
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
              <Inbox className="h-4 w-4 text-primary" /> Received Invitations
              {incomingRequests.length > 0 && (
                <span className="h-5 min-w-[20px] px-1 rounded-full bg-primary text-white text-[10px] font-bold flex items-center justify-center">
                  {incomingRequests.length}
                </span>
              )}
            </div>
            {incomingRequests.length === 0 ? (
              <Card className="p-6 text-center">
                <p className="text-xs text-slate-400">
                  No invitations yet. When a classmate invites you, it appears here instantly.
                </p>
              </Card>
            ) : (
              <div className="space-y-3">
                {incomingRequests.map((req) => {
                  const sender = registeredUsers.find((u) => u.id === req.sender_id);
                  return (
                    <Card
                      key={req.id}
                      className="p-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2.5 dark:bg-slate-900 dark:border-slate-800"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="h-10 w-10 rounded-full bg-gradient-to-br from-blue-500 to-indigo-600 text-white font-bold text-xs flex items-center justify-center shrink-0">
                          {getInitials(profileName(sender))}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                            {profileName(sender)}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            @{sender?.username || ''} wants to connect with you
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <Button
                          size="sm"
                          onClick={() => handleRespondInvite(req.id, 'accepted')}
                          className="h-8 text-xs gap-1.5 bg-emerald-600 hover:bg-emerald-700 text-white"
                        >
                          <Check className="h-3.5 w-3.5" /> Accept
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          onClick={() => handleRespondInvite(req.id, 'rejected')}
                          className="h-8 text-xs gap-1.5 text-red-500 border-red-200 dark:border-red-900"
                        >
                          <X className="h-3.5 w-3.5" /> Decline
                        </Button>
                      </div>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>

          {/* Outgoing */}
          <div className="space-y-4">
            <div className="flex items-center gap-2 text-sm font-bold text-slate-900 dark:text-slate-100">
              <Clock className="h-4 w-4 text-slate-400" /> Sent by you
            </div>
            {outgoingRequests.length === 0 ? (
              <Card className="p-6 text-center">
                <p className="text-xs text-slate-400">
                  Nothing waiting - go to Search Users and click "Invitation" on a classmate!
                </p>
              </Card>
            ) : (
              <div className="space-y-3">
                {outgoingRequests.map((req) => {
                  const receiver = registeredUsers.find((u) => u.id === req.receiver_id);
                  return (
                    <Card
                      key={req.id}
                      className="p-4 flex flex-wrap items-center justify-between gap-x-3 gap-y-2.5 dark:bg-slate-900 dark:border-slate-800"
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="h-10 w-10 rounded-full bg-amber-100 dark:bg-amber-950 text-amber-600 dark:text-amber-400 font-bold text-xs flex items-center justify-center shrink-0">
                          {getInitials(profileName(receiver))}
                        </div>
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                            {profileName(receiver)}
                          </p>
                          <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                            Pending ... waiting for {profileName(receiver)} to respond
                          </p>
                        </div>
                      </div>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => handleRespondInvite(req.id, 'rejected')}
                        className="h-8 text-xs gap-1.5 text-slate-500"
                      >
                        <Trash2 className="h-3.5 w-3.5" /> Cancel
                      </Button>
                    </Card>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ════════════ MY FRIENDS TAB ════════════ */}
      {activeTab === 'friends' && (
        <div className="space-y-6">
          {friends.length === 0 ? (
            <Card className="p-12 text-center space-y-4 dark:bg-slate-900 dark:border-slate-800">
              <div className="h-16 w-16 rounded-2xl bg-blue-50 dark:bg-blue-950 text-primary dark:text-blue-400 flex items-center justify-center mx-auto border border-blue-100 dark:border-blue-900">
                <UserPlus className="h-8 w-8" />
              </div>
              <div className="space-y-1">
                <h3 className="text-lg font-bold text-slate-900 dark:text-slate-100">
                  No Friends Yet
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 max-w-sm mx-auto">
                  Invite your classmates using the Search Users tab. Once they accept, you will both see each other here.
                </p>
              </div>
              <Button onClick={() => setActiveTab('search')} className="font-semibold text-xs gap-1.5">
                <Search className="h-4 w-4" /> Search Users Now
              </Button>
            </Card>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {friends.map((friend) => (
                <Card
                  key={friend.id}
                  className="p-5 flex items-center justify-between gap-4 dark:bg-slate-900 dark:border-slate-800"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <UserAvatar
                      src={friend.avatarUrl}
                      name={friend.name}
                      size="md"
                      className="rounded-2xl border-2 border-slate-200 dark:border-slate-700"
                    />
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                        {friend.name}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">@{friend.username}</p>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <Button
                      size="sm"
                      onClick={() => handleOpenChatWithUser(friend.name, friend.avatar, friend.id)}
                      className="h-9 text-xs gap-1.5 font-semibold bg-indigo-600 hover:bg-indigo-700 text-white"
                    >
                      <MessageSquare className="h-3.5 w-3.5" /> Message
                    </Button>
                    <Button
                      size="icon"
                      variant="ghost"
                      onClick={() => handleRemoveFriend(friend.id)}
                      className="h-9 w-9 text-red-500 hover:bg-red-50 dark:hover:bg-red-950/40"
                      title="Remove Friend"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </Card>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
