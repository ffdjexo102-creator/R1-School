import { describe, expect, it } from 'vitest';
import { evaluateRecordChallenge, type TowerRecordLike } from '@/lib/tower/xp';

const NOW = new Date('2026-08-16T12:00:00Z');
const LOCK_HOURS = 24;

const holder: TowerRecordLike = {
  id: 'r1',
  floor: 7,
  score: 900,
  student_id: 'alice',
  student_faculty_id: 'f-physics',
  tower_id: 't1',
  locked_until: null,
  lock_blocks_faculty_id: null,
};

function make(overrides: Partial<TowerRecordLike> = {}): TowerRecordLike {
  return { ...holder, ...overrides };
}

function challenge(overrides: Partial<Parameters<typeof evaluateRecordChallenge>[0]> = {}) {
  return evaluateRecordChallenge({
    record: holder,
    floor: 8,
    score: 950,
    isClimb: true,
    myUserId: 'bob',
    myFacultyId: 'f-math',
    now: NOW,
    lockHours: LOCK_HOURS,
    ...overrides,
  });
}

describe('record challenge (mirror of tower_submit_answer record block)', () => {
  it('a higher floor beats the record and is eligible', () => {
    const r = challenge({});
    expect(r.beats).toBe(true);
    expect(r.eligible).toBe(true);
    expect(r.crossFaculty).toBe(true);
    expect(r.lock).toEqual({
      until: new Date(NOW.getTime() + LOCK_HOURS * 3600_000),
      blocksFacultyId: 'f-physics',
    });
  });

  it('same floor with a higher score beats the record', () => {
    const r = challenge({ record: make({ floor: 8, score: 800 }), floor: 8, score: 850 });
    expect(r.beats).toBe(true);
    expect(r.eligible).toBe(true);
  });

  it('same floor with an equal/lower score does NOT beat', () => {
    const r = challenge({ record: make({ floor: 8, score: 900 }), floor: 8, score: 900 });
    expect(r.beats).toBe(false);
    expect(r.eligible).toBe(false);
    expect(r.lock).toBeNull();
  });

  it('review attempts (not a climb) are never record-eligible', () => {
    const r = challenge({ isClimb: false, floor: 7, score: 1000 });
    expect(r.beats).toBe(true);
    expect(r.eligible).toBe(false);
  });

  it('no existing record → always a fresh record', () => {
    const r = challenge({ record: null });
    expect(r.beats).toBe(true);
    expect(r.eligible).toBe(true);
    expect(r.crossFaculty).toBe(false);
    expect(r.lock).toBeNull();
  });

  it('same-faculty takeovers never lock', () => {
    const r = challenge({ myFacultyId: 'f-physics' });
    expect(r.crossFaculty).toBe(false);
    expect(r.lock).toBeNull();
  });

  it('no faculty → takeover never locks (faculty-less students)', () => {
    const r = challenge({ myFacultyId: null });
    expect(r.crossFaculty).toBe(false);
    expect(r.lock).toBeNull();
  });

  it('active lock blocks ONLY the defending faculty', () => {
    const active = make({ locked_until: new Date(NOW.getTime() + 5 * 3600_000).toISOString(), lock_blocks_faculty_id: 'f-physics' });
    const blocked = challenge({ record: active, myFacultyId: 'f-physics' });
    expect(blocked.beats).toBe(true);
    expect(blocked.eligible).toBe(true);
    expect(blocked.locked).toBe(true);
    expect(blocked.lock).toBeNull();

    const otherFaculty = challenge({ record: active, myFacultyId: 'f-math' });
    expect(otherFaculty.locked).toBe(false);
    expect(otherFaculty.crossFaculty).toBe(true);
  });

  it('the record holder is never blocked by their own lock', () => {
    const active = make({ locked_until: new Date(NOW.getTime() + 5 * 3600_000).toISOString(), lock_blocks_faculty_id: 'f-physics' });
    const r = challenge({ record: active, myUserId: 'alice', myFacultyId: 'f-physics' });
    expect(r.locked).toBe(false);
  });

  it('expired locks no longer block', () => {
    const expired = make({ locked_until: new Date(NOW.getTime() - 60_000).toISOString(), lock_blocks_faculty_id: 'f-physics' });
    const r = challenge({ record: expired, myFacultyId: 'f-physics' });
    expect(r.locked).toBe(false);
    expect(r.crossFaculty).toBe(false); // same faculty
  });

  it('no lock on a record → no blocking', () => {
    const r = challenge({ myFacultyId: 'f-physics' });
    expect(r.locked).toBe(false);
    expect(r.crossFaculty).toBe(false);
  });
});