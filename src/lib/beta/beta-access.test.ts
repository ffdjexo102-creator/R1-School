import { describe, expect, it } from 'vitest';
import {
  BETA_ACCESS_ROLES,
  BETA_FEATURES,
  canAccessBeta,
  isBetaApiPath,
  isBetaPath,
} from '@/lib/beta/beta-access';

describe('beta access — registry', () => {
  it('does NOT register the Infinite Tower — it graduated to a core student feature', () => {
    const tower = BETA_FEATURES.find((f) => f.key === 'tower');
    expect(tower).toBeUndefined();
    expect(isBetaPath('/tower')).toBe(false);
    expect(isBetaPath('/tower/mathematics')).toBe(false);
    expect(isBetaApiPath('/api/tower/join')).toBe(false);
    expect(isBetaApiPath('/api/tower/exercise')).toBe(false);
    expect(isBetaApiPath('/api/tower/submit')).toBe(false);
  });

  it('beta role policy stays teachers + admins (+ super_admin) — never students', () => {
    expect(BETA_ACCESS_ROLES).toEqual(['teacher', 'admin', 'super_admin']);
  });
});

describe('beta access — path detection', () => {
  it('does not flag core paths', () => {
    for (const p of ['/dashboard', '/lessons', '/tower', '/tower/algebra-1', '/']) {
      expect(isBetaPath(p), p).toBe(false);
    }
  });

  it('does not flag core API paths', () => {
    for (const p of ['/api/lessons', '/api/r1/me', '/api/towerx', '/api/tower/join']) {
      expect(isBetaApiPath(p), p).toBe(false);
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
