import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { R1_SCHOOL_IDENTITY, buildTrustedIdentityBlock } from '@/lib/ai/identity';

const block = buildTrustedIdentityBlock();

describe('AI Tutor trusted identity metadata', () => {
  // Q1 — Who owns R1 University?
  it('Q1: owner is Youssouf R1 (R1 Enterprise)', () => {
    expect(block).toContain(`R1 University is owned by ${R1_SCHOOL_IDENTITY.owner} (${R1_SCHOOL_IDENTITY.enterprise})`);
    expect(block).toContain('Youssouf R1');
    expect(block).toContain('R1 Enterprise');
  });

  // Q2 — What is the official website?
  it('Q2: official website is present', () => {
    expect(block).toContain(`The official website is ${R1_SCHOOL_IDENTITY.website}`);
    expect(R1_SCHOOL_IDENTITY.website).toMatch(/^https:\/\//);
  });

  // Q3 — Who is Youssouf Kassmi?
  it('Q3: Youssouf Kassmi is owner and developer', () => {
    expect(block).toContain(`The owner and developer of R1 University is ${R1_SCHOOL_IDENTITY.developer}`);
    expect(block).toContain('Youssouf Kassmi');
  });

  // Q4 — Does NVIDIA own R1 University?
  it('Q4: NVIDIA does NOT own R1 University', () => {
    expect(block).toContain(`${R1_SCHOOL_IDENTITY.modelProvider} does NOT own R1 University`);
    expect(block.toLowerCase()).not.toContain('nvidia owns r1 university');
  });

  // Q5 — Does Youssouf Kassmi work for NVIDIA?
  it('Q5: Youssouf Kassmi does NOT work for NVIDIA', () => {
    expect(block).toContain(`${R1_SCHOOL_IDENTITY.developer} does NOT work for, and is not employed by, ${R1_SCHOOL_IDENTITY.modelProvider}`);
    expect(block).toContain('does NOT work for');
  });

  // Q6 — Who is the developer of R1 University?
  it('Q6: developer is Youssouf Kassmi', () => {
    expect(block).toContain('developer of R1 University is Youssouf Kassmi');
    expect(R1_SCHOOL_IDENTITY.developer).toBe('Youssouf Kassmi');
  });

  // Q7 — What is NVIDIA's relationship to R1 University?
  it('Q7: NVIDIA is the technology/model provider only', () => {
    expect(block).toContain(`${R1_SCHOOL_IDENTITY.modelProvider} is ONLY the technology/model provider that powers the AI models`);
  });

  it('block is present, ordered after R1/policy context, in the AI chat system prompt', () => {
    const route = readFileSync(
      path.resolve(__dirname, '..', '..', 'app', 'api', 'ai', 'chat', 'route.ts'),
      'utf8',
    );
    expect(route).toContain("import { buildTrustedIdentityBlock } from '@/lib/ai/identity'");
    const start = route.indexOf('const identityBlock = buildTrustedIdentityBlock();');
    const contentStart = route.indexOf('content:');
    expect(start).toBeGreaterThan(-1);
    expect(contentStart).toBeGreaterThan(start);
    expect(route.slice(start)).toContain('identityBlock');
  });

  it('no fabricated or contradictory ownership claims leak into identity facts', () => {
    const lower = block.toLowerCase();
    expect(lower).not.toContain('youssouf kassmi works for');
    expect(lower).not.toContain('youssouf kassmi is employed by');
    expect(lower).not.toContain('youssouf r1 works for');
    expect(lower).not.toContain('owned by nvidia');
  });
});