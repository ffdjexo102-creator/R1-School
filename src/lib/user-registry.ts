import { UserProfile } from '@/context/AuthContext';

const KEYS = [
  'r1_registered_users_db_v2',
  'r1_registered_users_db',
  'r1_school_accounts_db',
  'r1_current_user_v2',
  'r1_current_user',
];

export function getAllRegisteredAccounts(): UserProfile[] {
  if (typeof window === 'undefined') return [];

  const accountsMap = new Map<string, UserProfile>();

  for (const key of KEYS) {
    try {
      const raw = localStorage.getItem(key);
      if (!raw) continue;

      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed)) {
        for (const u of parsed) {
          if (u && (u.email || u.username || u.displayName)) {
            const emailKey = (u.email || u.username || u.id).toLowerCase();
            if (!accountsMap.has(emailKey)) {
              accountsMap.set(emailKey, normalizeProfile(u));
            }
          }
        }
      } else if (parsed && typeof parsed === 'object') {
        const u = parsed;
        if (u.email || u.username || u.displayName) {
          const emailKey = (u.email || u.username || u.id).toLowerCase();
          if (!accountsMap.has(emailKey)) {
            accountsMap.set(emailKey, normalizeProfile(u));
          }
        }
      }
    } catch {
      // Ignore parse errors for stale keys
    }
  }

  const list = Array.from(accountsMap.values());
  // Save unified list back to primary key
  try {
    localStorage.setItem('r1_registered_users_db_v2', JSON.stringify(list));
  } catch {
    // Ignore
  }

  return list;
}

export function registerAccount(profile: UserProfile & { password?: string }) {
  if (typeof window === 'undefined') return;

  const currentList = getAllRegisteredAccounts();
  const cleanEmail = profile.email.toLowerCase();
  const idx = currentList.findIndex((u) => u.email.toLowerCase() === cleanEmail);

  const updatedProfile = normalizeProfile(profile);

  if (idx >= 0) {
    currentList[idx] = { ...currentList[idx], ...updatedProfile };
  } else {
    currentList.push(updatedProfile);
  }

  try {
    localStorage.setItem('r1_registered_users_db_v2', JSON.stringify(currentList));
  } catch (e) {
    console.error('Failed to save account:', e);
  }
}

function normalizeProfile(u: any): UserProfile {
  const email = (u.email || '').toLowerCase();
  const displayName = u.displayName || u.fullName || u.full_name || email.split('@')[0] || 'Student';
  const username = (u.username || u.preferred_username || email.split('@')[0] || 'student').toLowerCase();

  return {
    id: u.id || `usr_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`,
    email,
    displayName,
    username,
    avatarUrl: u.avatarUrl || u.avatar_url || '',
    bio: u.bio || '',
    role: u.role === 'teacher' || u.role === 'admin' ? u.role : 'student',
    roles: Array.isArray(u.roles) && u.roles.length ? u.roles : ['student'],
    stage: 'Stage 1',
    level: u.level ?? 1,
    xp: u.xp ?? 0,
    streak: u.streak ?? 0,
    completedLessons: u.completedLessons ?? 0,
    totalLessons: u.totalLessons ?? 0,
    avgScore: u.avgScore ?? 0,
    studyHours: u.studyHours ?? 0,
    joinedAt: u.joinedAt || 'Recently',
    provider: u.provider || 'email',
  };
}
