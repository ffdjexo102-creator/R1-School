import { describe, expect, it } from 'vitest';
import {
  BETA_ACCESS_ROLES,
  BETA_FEATURES,
  canAccessBeta,
  isBetaApiPath,
  isBetaPath,
} from '@/lib/beta/beta-access';

describe('beta access — registry', () => {
  it('registers the Infinite Tower as a beta feature (page + API)', () => {
    const tower = BETA_FEATURES.find((f) => f.key === 'tower');
    expect(tower).toBeDefined();
    expect(tower?.paths).toContain('/tower');
    expect(tower?.apiPrefixes).toContain('/api/tower');
  });

  it('beta is teachers + admins (+ super_admin) only — never students', () => {
    expect(BETA_ACCESS_ROLES).toEqual(['teacher', 'admin', 'super_admin']);
  });
});

describe('beta access — path detection', () => {
  it('detects beta page paths (exact + nested)', () => {
    expect(isBetaPath('/tower')).toBe(true);
    expect(isBetaPath('/tower/algebra-1')).toBe(true);
  });

  it('does not flag non-beta paths', () => {
    for (const p of ['/dashboard', '/lessons', '/towers', '/towerx', '/api/tower/join', '/']) {
      expect(isBetaPath(p), p).toBe(false);
    }
  });

  it('detects beta API paths (exact + nested)', () => {
    expect(isBetaApiPath('/api/tower/join')).toBe(true);
    expect(isBetaApiPath('/api/tower/exercise')).toBe(true);
    expect(isBetaApiPath('/api/tower/submit')).toBe(true);
  });

  it('does not flag non-beta API paths', () => {
    for (const p of ['/api/lessons', '/api/r1/me', '/api/towerx']) {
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