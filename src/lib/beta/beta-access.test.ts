import { describe, expect, it } from 'vitest';
import {
  BETA_ACCESS_ROLES,
  BETA_FEATURES,
  canAccessBeta,
  isBetaApiPath,
  isBetaPath,
} from '@/lib/beta/beta-access';

describe('beta access — registry', () => {
  it('registers Work Mode as Admin-only Beta', () => {
    const work = BETA_FEATURES.find((f) => f.key === 'work');
    expect(work).toBeDefined();
    expect(work?.apiPrefixes).toContain('/api/work');
  });

  it('beta role policy stays teachers + admins (+ super_admin) — never students', () => {
    expect(BETA_ACCESS_ROLES).toEqual(['teacher', 'admin', 'super_admin']);
  });

  it('Work Mode beta is Admin-only (teachers blocked, students blocked)', async () => {
    const { canAccessBetaForPath, WORK_BETA_ROLES } = await import('@/lib/beta/beta-access');
    expect(WORK_BETA_ROLES).toEqual(['admin', 'super_admin']);
    expect(canAccessBetaForPath('/api/work/projects', ['admin'])).toBe(true);
    expect(canAccessBetaForPath('/api/work/projects', ['super_admin'])).toBe(true);
    expect(canAccessBetaForPath('/api/work/projects', ['teacher'])).toBe(false);
    expect(canAccessBetaForPath('/api/work/projects', ['student'])).toBe(false);
    expect(canAccessBetaForPath('/api/work/projects', [])).toBe(false);
  });
});

describe('beta access — path detection', () => {
  it('does not flag core paths', () => {
    for (const p of ['/dashboard', '/lessons', '/', '/tower', '/tower/mathematics']) {
      expect(isBetaPath(p), p).toBe(false);
    }
  });

  it('does not flag removed tower API paths, still flags work APIs', () => {
    for (const p of ['/api/lessons', '/api/r1/me', '/api/towerx', '/api/tower/join', '/api/tower/exercise', '/api/tower/submit']) {
      expect(isBetaApiPath(p), p).toBe(false);
    }
    for (const p of ['/api/work/projects', '/api/faat/connect']) {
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
