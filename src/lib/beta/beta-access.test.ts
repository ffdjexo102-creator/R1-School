import { describe, expect, it } from 'vitest';
import {
  BETA_ACCESS_ROLES,
  BETA_FEATURES,
  canAccessBeta,
  isBetaApiPath,
  isBetaPath,
} from '@/lib/beta/beta-access';

describe('beta access — registry', () => {
  it('registers Curriculum (Infinite Tower) as Admin-only Beta — /tower is now beta', () => {
    const curriculum = BETA_FEATURES.find((f) => f.key === 'curriculum');
    expect(curriculum).toBeDefined();
    expect(curriculum?.paths).toContain('/tower');
    expect(curriculum?.apiPrefixes).toContain('/api/tower');
    expect(isBetaPath('/tower')).toBe(true);
    expect(isBetaPath('/tower/mathematics')).toBe(true);
    expect(isBetaApiPath('/api/tower/join')).toBe(true);
    expect(isBetaApiPath('/api/tower/exercise')).toBe(true);
    expect(isBetaApiPath('/api/tower/submit')).toBe(true);
  });

  it('beta role policy stays teachers + admins (+ super_admin) — never students', () => {
    expect(BETA_ACCESS_ROLES).toEqual(['teacher', 'admin', 'super_admin']);
  });

  it('Curriculum beta is Admin-only (teachers blocked, students blocked)', async () => {
    const { canAccessBetaForPath, CURRICULUM_BETA_ROLES } = await import('@/lib/beta/beta-access');
    expect(CURRICULUM_BETA_ROLES).toEqual(['admin', 'super_admin']);
    expect(canAccessBetaForPath('/tower', ['admin'])).toBe(true);
    expect(canAccessBetaForPath('/tower', ['super_admin'])).toBe(true);
    expect(canAccessBetaForPath('/tower', ['teacher'])).toBe(false);
    expect(canAccessBetaForPath('/tower', ['student'])).toBe(false);
    expect(canAccessBetaForPath('/tower', [])).toBe(false);
    expect(canAccessBetaForPath('/api/tower/join', ['teacher'])).toBe(false);
    expect(canAccessBetaForPath('/api/tower/join', ['admin'])).toBe(true);
  });
});

describe('beta access — path detection', () => {
  it('does not flag core paths (tower is now beta, so excluded)', () => {
    for (const p of ['/dashboard', '/lessons', '/']) {
      expect(isBetaPath(p), p).toBe(false);
    }
    // Curriculum paths are beta — must be flagged
    for (const p of ['/tower', '/tower/mathematics']) {
      expect(isBetaPath(p), p).toBe(true);
    }
  });

  it('does not flag core API paths (tower APIs are beta)', () => {
    for (const p of ['/api/lessons', '/api/r1/me', '/api/towerx']) {
      expect(isBetaApiPath(p), p).toBe(false);
    }
    for (const p of ['/api/tower/join', '/api/tower/exercise', '/api/tower/submit']) {
      expect(isBetaApiPath(p), p).toBe(true);
    }
  });
});

describe('beta access — role check', () => {
  it('teacher, admin and super_admin can access beta', () => {
    expect(canAccessBeta(['teacher'])).toBe(true);
    expect(canAccessBeta(['admin'])).toBe(true);
    expect(canAccessBeta(['super_admin'])).toBe(true);
    expect(canAccessBeta(['student', 'teacher'])).toBe(true);
  });

  it('students (or unknown/empty roles) cannot access beta', () => {
    expect(canAccessBeta(['student'])).toBe(false);
    expect(canAccessBeta([])).toBe(false);
    expect(canAccessBeta(['guest'])).toBe(false);
  });
});
