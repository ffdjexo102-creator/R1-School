import { describe, expect, it } from 'vitest';
import fs from 'node:fs';
import path from 'node:path';

/**
 * Regression — r1tube_channel_analytics used `v_to - v_from > INTERVAL '365 days'`.
 * DATE - DATE is integer days, so Postgres rejected the operator
 * ("operator does not exist: integer > interval") and the Studio Analytics
 * page always 500'd. The ceiling must compare integer days (or add INTERVAL
 * to a date).
 */
describe('r1tube_channel_analytics — interval ceiling', () => {
  const sql = fs.readFileSync(
    path.join(process.cwd(), 'supabase/migrations/20261013000001_fix_r1tube_channel_analytics.sql'),
    'utf8'
  );

  it('must not compare (date - date) to INTERVAL', () => {
    expect(sql).not.toMatch(/-\s*v_from\s*>\s*INTERVAL/i);
  });

  it('uses integer-day ceiling or date + interval comparison', () => {
    expect(sql).toMatch(/\(\s*v_to\s*-\s*v_from\s*\)\s*>\s*365/);
  });
});
