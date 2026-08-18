/**
 * R1 seed generator CLI — regenerates the committed migrations from the
 * TypeScript seed source of truth:
 *
 *   node scripts/generate-r1-domain-seed.ts
 *
 * Writes:
 *  - supabase/migrations/20260814000005_r1_40_domain_diagnostic_content.sql
 *    (content: stages, levels, skills, question banks for all 40 domains)
 *  - supabase/migrations/20260814000007_r1_diagnostic_review.sql
 *    (review schema + IMPOSSIBLE-tier human-review conversion)
 *
 * Both outputs are deterministic; both migrations are rerunnable.
 */
import { writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import {
  buildR1ContentMigration,
  buildR1ReviewMigration,
} from '../src/lib/r1/seed/generator.ts';

const CONTENT_FILE = fileURLToPath(
  new URL('../supabase/migrations/20260814000005_r1_40_domain_diagnostic_content.sql', import.meta.url)
);
const REVIEW_FILE = fileURLToPath(
  new URL('../supabase/migrations/20260814000007_r1_diagnostic_review.sql', import.meta.url)
);

const contentSql = buildR1ContentMigration();
const reviewSql = buildR1ReviewMigration();
writeFileSync(CONTENT_FILE, contentSql, 'utf8');
writeFileSync(REVIEW_FILE, reviewSql, 'utf8');

const mcCount = (contentSql.match(/'multiple_choice'/g) ?? []).length;
const freeTextCount = (contentSql.match(/'free_text'/g) ?? []).length;
console.log(`Wrote ${CONTENT_FILE}`);
console.log(`  ${contentSql.split('\n').length} lines, ${(contentSql.length / 1024).toFixed(1)} KB`);
console.log(`  multiple_choice rows: ${mcCount}, free_text rows: ${freeTextCount}`);
console.log(`Wrote ${REVIEW_FILE}`);
console.log(`  ${reviewSql.split('\n').length} lines, ${(reviewSql.length / 1024).toFixed(1)} KB`);
console.log(`  human-review conversions: ${(reviewSql.match(/grading_mode = 'human_review'/g) ?? []).length}`);
console.log(`  Generated from src/lib/r1/seed — review with git diff, then apply in Supabase.`);