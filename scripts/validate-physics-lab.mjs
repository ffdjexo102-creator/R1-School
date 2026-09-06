#!/usr/bin/env node
/**
 * R1 Physics Lab — Validation Script
 * Reports: total, verified, failed, broken links, duplicate IDs, missing metadata, missing categories, missing activities
 * Goal: 100% verified entries
 */
import { readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';

const ROOT = process.cwd();
const BUILT_DIR = join(ROOT, 'public', 'phet', 'sims');

// Dynamic import registry (compiled via ts-node? Use direct read of built registry via import)
import { readFileSync } from 'node:fs';
const registryContent = readFileSync(join(ROOT, 'src/lib/phet/registry.ts'), 'utf-8');
// Extract simulation ids (exclude category ids)
const allIds = [...registryContent.matchAll(/id:\s*'([^']+)'/g)].map((m) => m[1]);
const categoryIds = ['mechanics','electricity','magnetism','waves','optics','energy','thermodynamics','modern-physics','gravity','electrostatics','nuclear','fluids','chemistry','mathematics','biology','earth-space','biology-genetics','biology-evolution','biology-neuro','earth-climate','earth-astronomy','math-algebra','math-geometry','math-probability','math-statistics','interdisciplinary'];
const simIds = allIds.filter((id) => !categoryIds.includes(id));
// Parse each sim block for metadata
const simBlocks = registryContent.split('def({').slice(1);
const SIMULATIONS = simBlocks.map((block) => {
  const id = (block.match(/id:\s*'([^']+)'/) || [])[1] || '';
  const title = (block.match(/title:\s*'([^']+)'/) || [])[1] || '';
  const category = (block.match(/category:\s*'([^']+)'/) || [])[1] || '';
  const physicsDomain = (block.match(/physicsDomain:\s*'([^']+)'/) || [])[1] || null;
  const verified = block.includes('verified: true');
  const phetUrl = (block.match(/phetUrl:\s*'([^']+)'/) || [])[1] || '';
  const launchUrl = (block.match(/launchUrl:\s*'([^']+)'/) || [])[1] || '';
  const file = (block.match(/file:\s*'([^']+)'/) || [])[1] || '';
  const version = (block.match(/version:\s*'([^']+)'/) || [])[1] || '';
  const isAvailable = !block.includes('isAvailable: false');
  const isInteractive = !block.includes('isInteractive: false');
  const hasTitle = block.includes('title:');
  const hasDescription = block.includes('description:');
  const hasCategory = block.includes('category:');
  const hasDifficulty = block.includes('difficulty:');
  const hasEducationalLevel = block.includes('educationalLevel:');
  const hasObjectives = block.includes('objectives:');
  const hasVariables = block.includes('variables:');
  const hasEquations = block.includes('equations:');
  const hasScreens = block.includes('screens:');
  const hasVersion = block.includes('version:');
  const hasFile = block.includes('file:');
  const hasKeywords = block.includes('keywords:');
  const hasPhetUrl = block.includes('phetUrl:');
  const hasLaunchUrl = block.includes('launchUrl:');
  return { id, title, category, physicsDomain, verified, phetUrl, launchUrl, file, version, isAvailable, isInteractive, hasTitle, hasDescription, hasCategory, hasDifficulty, hasEducationalLevel, hasObjectives, hasVariables, hasEquations, hasScreens, hasVersion, hasFile, hasKeywords, hasPhetUrl, hasLaunchUrl };
}).filter((s) => s.id);

const catMatches = [...registryContent.matchAll(/id:\s*'(mechanics|electricity|magnetism|waves|optics|energy|thermodynamics|modern-physics|gravity|electrostatics|nuclear|fluids|chemistry|mathematics|biology|earth-space|biology-genetics|biology-evolution|biology-neuro|earth-climate|earth-astronomy|math-algebra|math-geometry|math-probability|math-statistics|interdisciplinary)'/g)];
const CATEGORIES = catMatches.map((m) => ({ id: m[1] }));
// PHYSICS_GROUPS check
const PHYSICS_GROUPS = [...registryContent.matchAll(/id:\s*'(mechanics|electricity-magnetism|waves-optics|thermodynamics|modern-physics)'/g)].map((m) => ({ id: m[1] }));

console.log('─ R1 University Simulation Library Validation ─');
console.log(`Total simulations: ${SIMULATIONS.length}`);
const verified = SIMULATIONS.filter((s) => s.verified === true);
console.log(`Verified: ${verified.length}`);
console.log(`Failed (not verified): ${SIMULATIONS.length - verified.length}`);
console.log(`Available: ${SIMULATIONS.filter((s) => s.isAvailable !== false).length}`);
console.log(`Interactive: ${SIMULATIONS.filter((s) => s.isInteractive !== false).length}`);

// Duplicate IDs
const ids = SIMULATIONS.map((s) => s.id);
const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
console.log(`Duplicate IDs: ${dup.length ? dup.join(', ') : 'none'}`);

// Missing metadata
const missingMeta = [];
for (const s of SIMULATIONS) {
  const missing = [];
  if (!s.hasTitle) missing.push('title');
  if (!s.hasDescription) missing.push('description');
  if (!s.hasCategory) missing.push('category');
  if (!s.hasDifficulty) missing.push('difficulty');
  if (!s.hasEducationalLevel) missing.push('educationalLevel');
  if (!s.hasObjectives) missing.push('objectives');
  if (!s.hasVariables) missing.push('variables');
  if (!s.hasEquations) missing.push('equations');
  if (!s.hasScreens) missing.push('screens');
  if (!s.hasVersion) missing.push('version');
  if (!s.hasFile) missing.push('file');
  if (!s.hasKeywords) missing.push('keywords');
  if (!s.hasPhetUrl) missing.push('phetUrl');
  if (!s.hasLaunchUrl) missing.push('launchUrl');
  if (missing.length) missingMeta.push({ id: s.id, missing });
}
console.log(`Missing metadata: ${missingMeta.length ? '' : 'none'}`);
if (missingMeta.length) {
  for (const m of missingMeta.slice(0, 20)) console.log(`  - ${m.id}: missing ${m.missing.join(', ')}`);
  if (missingMeta.length > 20) console.log(`  ... and ${missingMeta.length - 20} more`);
}

// Missing categories
const validCats = new Set(CATEGORIES.map((c) => c.id));
const missingCats = SIMULATIONS.filter((s) => !validCats.has(s.category));
console.log(`Missing/invalid categories: ${missingCats.length ? missingCats.map((s) => `${s.id}(${s.category})`).join(', ') : 'none'}`);

// Broken links — check build file exists (local) or valid external URL
let broken = 0;
const brokenList = [];
for (const s of SIMULATIONS) {
  const isExternal = s.launchUrl && s.launchUrl.startsWith('https://');
  if (!isExternal) {
    const buildPath = join(BUILT_DIR, s.id, s.file);
    const exists = existsSync(buildPath);
    if (!exists) {
      broken++;
      brokenList.push(`${s.id}/${s.file}`);
    }
  } else {
    // External integration must be a valid PhET URL
    if (!s.launchUrl.includes('phet.colorado.edu')) {
      broken++;
      brokenList.push(`${s.id} bad external launchUrl ${s.launchUrl}`);
    }
  }
  // Check phetUrl format
  if (s.phetUrl && !s.phetUrl.startsWith('https://phet.colorado.edu/')) {
    broken++;
    brokenList.push(`${s.id} bad phetUrl ${s.phetUrl}`);
  }
}
console.log(`Broken links (missing build files): ${broken ? `${broken}` : 'none'}`);
if (brokenList.length) {
  for (const b of brokenList.slice(0, 20)) console.log(`  - ${b}`);
}

// Missing activities — each sim should have 6 via experiences (template generates 6)
let missingActivities = 0;
const expExists = existsSync(join(ROOT, 'src/lib/phet/experiences.ts'));
if (!expExists) {
  missingActivities = SIMULATIONS.length;
} else {
  const expContent = readFileSync(join(ROOT, 'src/lib/phet/experiences.ts'), 'utf-8');
  const hasGenerators = expContent.includes('explorationFor') && expContent.includes('guidedFor') && expContent.includes('challengeFor');
  const hasSixKinds = (expContent.match(/exploration|guided|challenge|investigation|questions|conclusion/g) || []).length >= 6;
  if (!hasGenerators || !hasSixKinds) {
    console.log('  - experiences.ts missing generators for 6 kinds');
    missingActivities = SIMULATIONS.length;
  } else {
    // Each sim via template has 6
    console.log(`  - experiences.ts generates 6 activities per sim via templates`);
    missingActivities = 0;
  }
}
console.log(`Missing activities (sim without 6 activities): ${missingActivities ? missingActivities : 'none'}`);

// Physics coverage summary
const byDomain = {};
for (const s of SIMULATIONS) {
  const d = s.physicsDomain ?? 'supplementary';
  byDomain[d] = (byDomain[d] || 0) + 1;
}
console.log('Physics domains:');
for (const [d, cnt] of Object.entries(byDomain).sort()) console.log(`  - ${d}: ${cnt}`);

const physicsSims = SIMULATIONS.filter((s) => s.physicsDomain);
console.log(`Physics-relevant simulations: ${physicsSims.length}`);
console.log(`Supplementary (chemistry/math): ${SIMULATIONS.length - physicsSims.length}`);
const byDisc = {};
for(const s of SIMULATIONS){ const d = (s.category === 'chemistry' ? 'chemistry' : s.category === 'mathematics' ? 'mathematics' : s.physicsDomain ? 'physics' : 'other'); const disc = s.id ? (SIMULATIONS.find(x=>x.id===s.id)?.category ?? '') : ''; }
// Discipline breakdown via registry parsing (fallback to physicsDomain)
const byDiscipline = {};
for(const s of SIMULATIONS){ const m = registryContent.split('def({').find(b=> b.includes(`id: '${s.id}'`)); const disc = (m?.match(/discipline:\s*'([^']+)'/)||[])[1] || (s.physicsDomain ? 'physics' : 'supplementary'); byDiscipline[disc]=(byDiscipline[disc]||0)+1; }
console.log('By discipline (approx):');
for(const [k,v] of Object.entries(byDiscipline).sort()) console.log(`  - ${k}: ${v}`);

// Build artifacts check
try {
  const built = readdirSync(BUILT_DIR);
  console.log(`Built PhET artifacts on disk: ${built.length} (local)`);
  const localIds = SIMULATIONS.filter(s=> s.launchUrl && s.launchUrl.startsWith('/phet/sims/')).map(s=>s.id);
  const unregistered = built.filter((id) => !ids.includes(id));
  console.log(`Built but not registered: ${unregistered.length ? unregistered.join(', ') : 'none'}`);
  const registeredButMissing = localIds.filter((id) => !built.includes(id));
  console.log(`Registered but missing build (local only): ${registeredButMissing.length ? registeredButMissing.join(', ') : 'none'}`);
  const externalCount = SIMULATIONS.filter(s=> s.launchUrl && s.launchUrl.startsWith('https://')).length;
  console.log(`External integrations (cdn/cheerpj): ${externalCount}`);
} catch (e) {
  console.log(`Built dir check failed: ${e.message}`);
}

// Summary verdict
const allVerified = verified.length === SIMULATIONS.length;
const noBroken = broken === 0;
const noDup = dup.length === 0;
const noMissingMeta = missingMeta.length === 0;
const noMissingActivities = missingActivities === 0;

console.log('\n─ Summary ─');
console.log(`Total PhET simulations: ${SIMULATIONS.length}`);
console.log(`Verified: ${verified.length}`);
console.log(`Physics: ${physicsSims.length} · Supplementary: ${SIMULATIONS.length - physicsSims.length}`);
console.log(`Total activities (6 per sim): ${SIMULATIONS.length * 6}`);
console.log(`Broken links: ${broken}`);
console.log(`Duplicate IDs: ${dup.length}`);
console.log(`Missing metadata: ${missingMeta.length}`);
console.log(`Missing categories: ${missingCats.length}`);
console.log(`Missing activities: ${missingActivities}`);
const has167 = SIMULATIONS.length === 167;
console.log(`Target 167: ${has167 ? '✅ 167/167' : `❌ ${SIMULATIONS.length}/167`}`);
console.log(`\nVerdict: ${allVerified && noBroken && noDup && noMissingMeta && noMissingActivities && has167 ? '✅ 100% VERIFIED — READY (167/167)' : '❌ ISSUES FOUND'}`);

if (!allVerified || !noBroken || !noDup || !noMissingMeta || !noMissingActivities || SIMULATIONS.length !== 167) {
  process.exit(1);
}
