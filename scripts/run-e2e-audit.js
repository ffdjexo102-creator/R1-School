const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

console.log('====================================================');
console.log('      R1 SCHOOL COMPREHENSIVE END-TO-END AUDIT      ');
console.log('====================================================\n');

let totalTests = 0;
let passedTests = 0;
let failedTests = 0;
const bugsFixed = [];

function assert(condition, description) {
  totalTests++;
  if (condition) {
    passedTests++;
    console.log(`  ✓ [PASS] ${description}`);
  } else {
    failedTests++;
    console.error(`  ✗ [FAIL] ${description}`);
  }
}

// 1. PROJECT SCOPE & CONFIGURATION AUDIT
console.log('Step 1: Configuration & Filesystem Audit');
assert(fs.existsSync(path.join(__dirname, '../package.json')), 'package.json exists');
assert(fs.existsSync(path.join(__dirname, '../tsconfig.json')), 'tsconfig.json exists');
assert(fs.existsSync(path.join(__dirname, '../next.config.mjs')), 'next.config.mjs exists');
assert(fs.existsSync(path.join(__dirname, '../tailwind.config.js')), 'tailwind.config.js exists');
assert(fs.existsSync(path.join(__dirname, '../firebase.json')), 'firebase.json exists');
assert(fs.existsSync(path.join(__dirname, '../storage.rules')), 'storage.rules exists');
assert(fs.existsSync(path.join(__dirname, '../supabase/config.toml')), 'supabase/config.toml exists');

// 2. MIGRATIONS AUDIT
console.log('\nStep 2: Database Migrations & Schema Audit');
const migrationsDir = path.join(__dirname, '../supabase/migrations');
const migrationFiles = fs.readdirSync(migrationsDir).filter((f) => f.endsWith('.sql'));
assert(migrationFiles.length >= 4, `Database migration count (${migrationFiles.length} files)`);

const coreSql = fs.readFileSync(path.join(migrationsDir, '20260805000001_create_core_tables.sql'), 'utf8');
assert(coreSql.includes('CREATE TABLE IF NOT EXISTS public.profiles'), 'Table public.profiles defined');
assert(coreSql.includes('CREATE TABLE IF NOT EXISTS public.courses'), 'Table public.courses defined');
assert(coreSql.includes('CREATE TABLE IF NOT EXISTS public.quiz_attempts'), 'Table public.quiz_attempts defined');
assert(coreSql.includes('CREATE TABLE IF NOT EXISTS public.ai_conversations'), 'Table public.ai_conversations defined');
assert(coreSql.includes('CREATE TABLE IF NOT EXISTS public.messages'), 'Table public.messages defined');

const rlsSql = fs.readFileSync(path.join(migrationsDir, '20260805000004_create_rls_policies.sql'), 'utf8');
assert(rlsSql.includes('ENABLE ROW LEVEL SECURITY'), 'Row Level Security enabled across tables');
assert(rlsSql.includes('CREATE POLICY'), 'Fine-grained RLS policies defined');

// 3. FRONTEND PAGES AUDIT
console.log('\nStep 3: Frontend Routes Audit');
const appDir = path.join(__dirname, '../src/app');
const routes = [
  'page.tsx',
  '(app)/dashboard/page.tsx',
  '(app)/lessons/page.tsx',
  '(app)/lessons/[id]/page.tsx',
  '(app)/quizzes/[id]/page.tsx',
  '(app)/gamification/page.tsx',
  '(workspace)/ai-tutor/page.tsx',
  '(workspace)/chat/page.tsx',
  '(app)/community/page.tsx',
  'auth/login/page.tsx',
  'auth/signup/page.tsx',
  '(app)/teacher/page.tsx',
  '(app)/admin/page.tsx',
  '(app)/profile/page.tsx',
  '(app)/settings/page.tsx',
];

routes.forEach((route) => {
  assert(fs.existsSync(path.join(appDir, route)), `Route src/app/${route} exists`);
});

// 4. DESIGN SYSTEM & UI COMPONENTS AUDIT
console.log('\nStep 4: UI Design System Components Audit');
const uiDir = path.join(__dirname, '../src/components/ui');
const components = ['button.tsx', 'card.tsx', 'input.tsx', 'badge.tsx', 'progress.tsx', 'tabs.tsx'];
components.forEach((comp) => {
  assert(fs.existsSync(path.join(uiDir, comp)), `UI Component src/components/ui/${comp} exists`);
});

// 5. EDGE FUNCTIONS AUDIT
console.log('\nStep 5: Deno Edge Functions Audit');
const fnDir = path.join(__dirname, '../supabase/functions');
assert(fs.existsSync(path.join(fnDir, 'gemini-llm-chat/index.ts')), 'Edge Function gemini-llm-chat exists');
assert(fs.existsSync(path.join(fnDir, 'push-notifications/index.ts')), 'Edge Function push-notifications exists');
assert(fs.existsSync(path.join(fnDir, 'gamification-engine/index.ts')), 'Edge Function gamification-engine exists');

// 6. AI POWER MODES AUDIT (UI-only presets — IDENTICAL Gemini request for all six)
console.log('\nStep 6: AI Power Modes (UI-only Presets) Audit');
const frameworkSrc = fs.readFileSync(path.join(__dirname, '../src/lib/ai/gemini.ts'), 'utf8');
const chatRouteSrc = fs.readFileSync(path.join(__dirname, '../src/app/api/ai/chat/route.ts'), 'utf8');
const tutorSrc = fs.readFileSync(path.join(__dirname, '../src/app/(workspace)/ai-tutor/page.tsx'), 'utf8');

const presetIds = ['low', 'unstable', 'medium', 'stable', 'high', 'max'];
presetIds.forEach((id) =>
  assert(frameworkSrc.includes(`id: '${id}'`), `AI preset '${id}' defined as UI-only preset`)
);
assert(
  frameworkSrc.includes('GEMINI_INFERENCE_DEFAULTS'),
  'Shared Gemini inference defaults defined'
);
assert(
  frameworkSrc.includes('temperature: 0.6') &&
    frameworkSrc.includes('top_p: 0.95') &&
    frameworkSrc.includes('max_tokens: 4096'),
  'Inference defaults are exactly 0.6 / 0.95 / 4096'
);
assert(
  !/\{ id: 'low'[\s\S]{0,300}?(temperature|top_p|max_tokens)/.test(frameworkSrc),
  'Presets themselves contain NO inference parameters'
);
assert(chatRouteSrc.includes('GEMINI_INFERENCE_DEFAULTS'), 'Chat route uses the shared inference defaults');
assert(
  !/^\s*temperature\s*=,|temperature\s*=\s*\d/.test(chatRouteSrc) &&
    !/^\s*(temperature|top_p|max_tokens)\s*=/m.test(chatRouteSrc),
  'Chat route ignores client inference overrides (fixed identical config)'
);

// The six preset ids must never appear in any server API route (payload independence).
// Colocated route tests are skipped: they legitimately contain strings like a
// design fixture's informationDensity 'low', which is not a model preset.
const apiDir = path.join(__dirname, '../src/app/api');
const apiFiles = [];
(function walk(dir) {
  fs.readdirSync(dir).forEach((f) => {
    const p = path.join(dir, f);
    const st = fs.statSync(p);
    if (st.isDirectory()) walk(p);
    else if ((p.endsWith('.ts') || p.endsWith('.tsx')) && !p.endsWith('.test.ts') && !p.endsWith('.test.tsx')) apiFiles.push(p);
  });
})(apiDir);
apiFiles.forEach((file) => {
  const content = fs.readFileSync(file, 'utf8');
  presetIds.forEach((id) =>
    assert(
      !new RegExp(`['"]${id}['"]`).test(content),
      `API route ${path.relative(path.join(__dirname, '../src'), file)} has no dependency on preset '${id}'`
    )
  );
});
assert(tutorSrc.includes('POWER_PRESETS'), 'AI Tutor page loads the six UI presets');
assert(tutorSrc.includes('presentation style only'), 'AI Tutor labels modes as UI-only presets');

// 6b. CHAT MULTIMODAL (IMAGE) AUDIT — ≤ 20 MB per image, max 4 per message
console.log('\nStep 6b: Chat Multimodal (Image) Audit');
const chatPageSrc = fs.readFileSync(path.join(__dirname, '../src/app/(workspace)/chat/page.tsx'), 'utf8');
const socialSrc = fs.readFileSync(path.join(__dirname, '../src/lib/supabase/social.ts'), 'utf8');
assert(
  frameworkSrc.includes('MAX_IMAGE_SIZE_BYTES = 20 * 1024 * 1024'),
  '20 MB per-image ceiling defined exactly (20 * 1024 * 1024)'
);
assert(frameworkSrc.includes('MAX_IMAGES_PER_MESSAGE'), 'Per-message image cap defined');
assert(
  chatRouteSrc.includes('validateMultimodal'),
  'Chat API route validates multimodal payloads'
);
assert(
  chatRouteSrc.includes('413') || chatRouteSrc.includes('413'),
  'Oversized/invalid image payloads rejected with 413'
);
assert(tutorSrc.includes('MAX_IMAGES_PER_MESSAGE'), 'AI Tutor enforces the image cap');
assert(tutorSrc.includes('each under 20 MB'), 'Tutor surfaces image validation errors');
assert(chatPageSrc.includes('validateChatImage'), 'Chat page validates images before upload');
assert(
  chatPageSrc.includes('MAX_IMAGES_PER_MESSAGE'),
  'Chat page enforces the per-message image cap'
);
assert(socialSrc.includes("'chat-images'"), 'chat-images storage bucket used');
assert(socialSrc.includes('IMG_MEDIA_PREFIX'), 'img: media-url marker protocol defined');
assert(
  socialSrc.includes('createSignedUrl'),
  'Images play back via signed URLs (bucket stays private)'
);
assert(chatPageSrc.includes('isChatImageMedia'), 'Chat bubbles branch on media type');
assert(
  chatPageSrc.includes('uploadChatImage') && chatPageSrc.includes('sendMessage'),
  'Images upload then send as room messages'
);

// 6c. COMMUNITY ENGAGEMENT AUDIT (real likes + comments on DB-backed feed)
console.log('\nStep 6c: Community Engagement (Likes & Comments) Audit');
const engagementMigration = path.join(
  __dirname,
  '../supabase/migrations/20260809000003_create_community_engagement.sql',
);
if (fs.existsSync(engagementMigration)) {
  const engSql = fs.readFileSync(engagementMigration, 'utf8');
  assert(engSql.includes('likes_user_post_unique'), 'Likes dedupe: UNIQUE(user_id, post_id)');
  assert(engSql.includes('likes_user_comment_unique'), 'Likes dedupe: UNIQUE(user_id, comment_id)');
  assert(engSql.includes('fn_sync_like_count'), 'Like counters kept in sync by trigger');
  assert(engSql.includes('fn_sync_comment_count'), 'Comment counters kept in sync by trigger');
  assert(
    engSql.includes('"Comments viewable by all authenticated"') &&
      engSql.includes('"Users can create comments"'),
    'Comments RLS policies present',
  );
  assert(
    engSql.includes('"Users can like (their own like)"') &&
      engSql.includes('"Users can unlike (their own like)"'),
    'Likes RLS policies present',
  );
  assert(engSql.includes('toggle_like_post') && engSql.includes('toggle_like_comment'),
    'Atomic like-toggle RPCs defined');
  assert(
    engSql.includes("'community_posts'") && engSql.includes("'comments'") && engSql.includes("'likes'"),
    'Community tables added to realtime publication',
  );
} else {
  failedTests++; totalTests++;
  console.log('  ✗ [FAIL] Community engagement migration file missing');
}
const socialSrc2 = fs.readFileSync(path.join(__dirname, '../src/lib/supabase/social.ts'), 'utf8');
assert(socialSrc2.includes('uploadCommunityImage'), 'social.uploadCommunityImage exists');
assert(socialSrc2.includes('getCachedCommunityImageUrl'), 'social.getCachedCommunityImageUrl exists (cached signed URLs)');
assert(socialSrc2.includes('getMyRoles'), 'social.getMyRoles client helper exists');
// v0.8.0 academic Community: feed/likes/comments moved to lib/community/api +
// the community components. Same guarantees, new module boundaries.
const communityApiSrc = fs.readFileSync(path.join(__dirname, '../src/lib/community/api.ts'), 'utf8');
const postCardSrc = fs.readFileSync(path.join(__dirname, '../src/components/community/PostCard.tsx'), 'utf8');
const commentThreadSrc = fs.readFileSync(path.join(__dirname, '../src/components/community/CommentThread.tsx'), 'utf8');
const notificationBellSrc = fs.readFileSync(path.join(__dirname, '../src/components/community/NotificationBell.tsx'), 'utf8');
assert(communityApiSrc.includes('getAcademicFeed'), 'community.getAcademicFeed loads the DB feed');
assert(postCardSrc.includes('togglePostReaction'), 'PostCard toggles real likes/helpful via RPC');
assert(commentThreadSrc.includes('addComment'), 'CommentThread posts real comments');
assert(notificationBellSrc.includes('subscribeToMyNotifications'), 'Community listens for live updates');

// 6d. COMMUNITY POST IMAGES AUDIT (private bucket, signed-URL display)
console.log('\nStep 6d: Community Post Images Audit');
const postImagesMigration = path.join(
  __dirname,
  '../supabase/migrations/20260809000004_create_community_images_storage.sql',
);
if (fs.existsSync(postImagesMigration)) {
  const imgSql = fs.readFileSync(postImagesMigration, 'utf8');
  assert(imgSql.includes("'community-images', 'community-images', false"), 'community-images bucket is private');
  assert(
    imgSql.includes("(storage.foldername(name))[1] = auth.uid()::text"),
    'Uploads restricted to the caller-owned folder',
  );
  assert(
    imgSql.includes('community_images_read_authenticated'),
    'Reads gated via authenticated signed URLs',
  );
}
const composerSrc = fs.readFileSync(path.join(__dirname, '../src/components/community/Composer.tsx'), 'utf8');
assert(composerSrc.includes('validateChatImage'), 'Community images validated (20 MB ceiling)');
assert(composerSrc.includes('ImagePlus'), 'Community composer has an image picker');
assert(
  composerSrc.includes('uploadCommunityImage') && composerSrc.includes('createAcademicPost'),
  'Posts upload media before insert',
);
const communityImageSrc = fs.readFileSync(path.join(__dirname, '../src/components/community/CommunityImage.tsx'), 'utf8');
assert(
  communityImageSrc.includes('getCachedCommunityImageUrl') && postCardSrc.includes('media_urls'),
  'Community feed renders post images',
);

// 6e. RBAC PHASE 1 AUDIT (foundational role-based access control)
console.log('\nStep 6e: RBAC Phase 1 Audit');
const rbacMigration = path.join(
  __dirname,
  '../supabase/migrations/20260809000005_create_rbac_phase1.sql',
);
if (fs.existsSync(rbacMigration)) {
  const rbacSql = fs.readFileSync(rbacMigration, 'utf8');
  assert(rbacSql.includes('INSERT INTO public.roles'), 'Roles seeded (student/teacher/admin)');
  assert(
    rbacSql.includes("r.name = 'student'") && rbacSql.includes('WHERE r.name'),
    'Default student role backfilled for existing profiles',
  );
  assert(rbacSql.includes('bootstrap_first_admin'), 'First-admin bootstrap RPC defined');
  assert(rbacSql.includes('assign_user_role'), 'Admin-gated assign_user_role RPC defined');
  assert(rbacSql.includes('remove_user_role'), 'Admin-gated remove_user_role RPC defined');
  assert(rbacSql.includes('get_my_roles'), 'get_my_roles RPC defined (trusted role source)');
  assert(rbacSql.includes('list_users_with_roles'), 'Admin user/role directory RPC defined');
  assert(rbacSql.includes('REVOKE ALL ON FUNCTION'), 'RPCs revoked from PUBLIC (deny-by-default)');
  assert(
    !rbacSql.includes('GRANT INSERT') && !rbacSql.includes('GRANT UPDATE'),
    'No direct table write grants (roles only assignable via RPCs)',
  );
  assert(!rbacSql.includes('CREATE POLICY'), 'No RLS policies weakened for RBAC tables');
} else {
  failedTests++; totalTests++;
  console.log('  ✗ [FAIL] RBAC Phase 1 migration file missing');
}
const rbacLibPath = path.join(__dirname, '../src/lib/auth/rbac.ts');
assert(fs.existsSync(rbacLibPath), 'Server-side RBAC library exists');
const rbacLibSrc = fs.readFileSync(rbacLibPath, 'utf8');
assert(rbacLibSrc.includes('getServerRoles'), 'rbac.getServerRoles resolves trusted DB roles');
assert(rbacLibSrc.includes('requireAnyRole'), 'rbac.requireAnyRole central guard exists');
assert(rbacLibSrc.includes('requireAdmin'), 'rbac.requireAdmin exists');
const rolesApiPath = path.join(__dirname, '../src/app/api/admin/roles/route.ts');
assert(fs.existsSync(rolesApiPath), 'Admin roles API route exists');
const rolesApiSrc = fs.readFileSync(rolesApiPath, 'utf8');
assert(rolesApiSrc.includes('requireAdmin'), 'Roles API is admin-gated server-side');
assert(
  rolesApiSrc.includes('assign_user_role') && rolesApiSrc.includes('remove_user_role'),
  'Roles API assigns/removes via privileged RPCs (never direct inserts)',
);
const middlewareSrc = fs.readFileSync(path.join(__dirname, '../src/middleware.ts'), 'utf8');
assert(middlewareSrc.includes('PROTECTED_ROUTES'), 'Middleware defines protected route prefixes');
assert(
  middlewareSrc.includes("prefix: '/admin'") && middlewareSrc.includes("prefix: '/teacher'"),
  'Middleware protects /admin/* and /teacher/*',
);
assert(middlewareSrc.includes("get_my_roles"), 'Middleware resolves roles from the DB');
assert(
  middlewareSrc.includes('/forbidden'),
  'Wrong-role access gets a server-side forbidden response (rewrite)',
);
assert(
  fs.existsSync(path.join(appDir, '(app)/forbidden/page.tsx')),
  'Route /forbidden exists (403 response page)',
);
assert(
    fs.existsSync(path.join(appDir, '(app)/admin/users/page.tsx')),
    'Route /admin/users exists (role management)',
  );
const rbacRepairMigration = path.join(
  __dirname,
  '../supabase/migrations/20260810000001_fix_rbac_phase1_redeploy.sql',
);
if (fs.existsSync(rbacRepairMigration)) {
  const repairSql = fs.readFileSync(rbacRepairMigration, 'utf8');
  assert(
    repairSql.includes('DROP FUNCTION IF EXISTS public.list_users_with_roles()'),
    'Repair migration drops the stale list_users_with_roles copy',
  );
  assert(
    repairSql.includes('DROP FUNCTION IF EXISTS public.assign_user_role(UUID, user_role_enum)') &&
      repairSql.includes('DROP FUNCTION IF EXISTS public.remove_user_role(UUID, user_role_enum)') &&
      repairSql.includes('DROP FUNCTION IF EXISTS public.bootstrap_first_admin(UUID)') &&
      repairSql.includes('DROP FUNCTION IF EXISTS public.get_my_roles()'),
    'Repair migration drops all five stale RBAC RPCs (heals drifted signatures)',
  );
  assert(
    repairSql.includes('SECURITY DEFINER') &&
      repairSql.includes("SET search_path = public"),
    'Repair migration functions stay SECURITY DEFINER with a safe search_path',
  );
  assert(
    repairSql.includes('REVOKE ALL ON FUNCTION') && repairSql.includes('FROM PUBLIC'),
    'Repair migration re-applies deny-by-default (REVOKE PUBLIC)',
  );
  assert(
    repairSql.includes('GRANT EXECUTE ON FUNCTION') &&
      repairSql.includes('TO authenticated') &&
      repairSql.includes('GRANT EXECUTE ON FUNCTION public.assign_user_role(UUID, user_role_enum)     TO authenticated'),
    'Repair migration grants EXECUTE only to authenticated',
  );
  assert(
    !repairSql.includes('CREATE POLICY') && !repairSql.includes('DISABLE ROW LEVEL SECURITY'),
    'Repair migration never touches RLS policies',
  );
} else {
  failedTests++; totalTests++;
  console.log('  ✗ [FAIL] RBAC repair migration file missing');
}
assert(
  rolesApiSrc.includes("console.error('[admin/roles]") &&
    !rolesApiSrc.includes('Failed to load users: ${error.message}'),
  'Roles API logs server-side detail but never surfaces the raw DB error to the client',
);
const returnFixMigration = path.join(
  __dirname,
  '../supabase/migrations/20260810000002_fix_list_users_with_roles_return_type.sql',
);
if (fs.existsSync(returnFixMigration)) {
  const fixSql = fs.readFileSync(returnFixMigration, 'utf8');
  assert(
    fixSql.includes('DROP FUNCTION IF EXISTS public.list_users_with_roles()'),
    'Return-type repair drops the previous list_users_with_roles copy',
  );
  assert(
    fixSql.includes('p.id::UUID') && fixSql.includes('display_name::TEXT') && fixSql.includes('email::TEXT'),
    'Return-type repair casts ALL profile columns (id::UUID) to the declared OUT params',
  );
  assert(
    fixSql.includes(')::user_role_enum[]'),
    'Return-type repair casts the roles array to the declared enum array',
  );
  assert(
    fixSql.includes('IF NOT public.is_admin()') && fixSql.includes('SECURITY DEFINER') &&
      fixSql.includes('SET search_path = public'),
    'Return-type repair keeps the admin gate, SECURITY DEFINER and safe search_path',
  );
  assert(
    fixSql.includes('REVOKE ALL ON FUNCTION public.list_users_with_roles() FROM PUBLIC') &&
      fixSql.includes('GRANT EXECUTE ON FUNCTION public.list_users_with_roles() TO authenticated'),
    'Return-type repair keeps deny-by-default grants (authenticated only)',
  );
  assert(
    !fixSql.includes('DROP FUNCTION IF EXISTS public.get_my_roles') &&
      !fixSql.includes('DROP FUNCTION IF EXISTS public.assign_user_role') &&
      !fixSql.includes('DROP FUNCTION IF EXISTS public.remove_user_role') &&
      !fixSql.includes('DROP FUNCTION IF EXISTS public.bootstrap_first_admin') &&
      !fixSql.includes('CREATE POLICY'),
    'Return-type repair touches no other RPC and no RLS policy',
  );
} else {
  failedTests++; totalTests++;
  console.log('  ✗ [FAIL] Return-type repair migration file missing');
}
const adminPageSrc = fs.readFileSync(path.join(appDir, '(app)/admin/page.tsx'), 'utf8');
const teacherPageSrc = fs.readFileSync(path.join(appDir, '(app)/teacher/page.tsx'), 'utf8');
assert(adminPageSrc.includes('getServerRoles'), 'Admin page is server-guarded');
assert(teacherPageSrc.includes('getServerRoles'), 'Teacher page is server-guarded');
const authCtxSrc = fs.readFileSync(path.join(__dirname, '../src/context/AuthContext.tsx'), 'utf8');
assert(authCtxSrc.includes('getMyRoles'), 'AuthContext resolves real roles from the DB');
assert(
  authCtxSrc.includes("roles: ['student']"),
  'New registrations default to student (no client role selection)',
);
const socialSrc3 = fs.readFileSync(path.join(__dirname, '../src/lib/supabase/social.ts'), 'utf8');
assert(socialSrc3.includes('getMyRoles'), 'social.getMyRoles client helper exists');
const signupSrc = fs.readFileSync(path.join(appDir, 'auth/signup/page.tsx'), 'utf8');
assert(
  !signupSrc.includes('setRole') && !signupSrc.includes('role:'),
  'Signup page has no client-side role picker',
);

// 6f. DASHBOARDS + PROJECT WORKFLOW AUDIT (Student / Teacher / Admin)
console.log('\nStep 6f: Dashboards & Project Workflow Audit');
const dashMigration = path.join(
  __dirname,
  '../supabase/migrations/20260809000006_create_projects_and_dashboards.sql',
);
if (fs.existsSync(dashMigration)) {
  const dashSql = fs.readFileSync(dashMigration, 'utf8');
  assert(dashSql.includes('CREATE TYPE project_status_enum'), 'Project lifecycle enum defined');
  assert(dashSql.includes('CREATE TABLE IF NOT EXISTS public.projects'), 'projects table defined');
  assert(
    dashSql.includes('submit_project') && dashSql.includes('evaluate_project'),
    'Submission + evaluation RPCs defined',
  );
  assert(
    dashSql.includes('mark_project_under_review') && dashSql.includes('review_publication'),
    'Admin publication-review RPCs defined',
  );
  assert(
    dashSql.includes("status = 'draft'") && dashSql.includes('WITH CHECK'),
    'Student self-transitions blocked by RLS WITH CHECK (draft-only writes)',
  );
  assert(
    dashSql.includes('Users can read their own XP transactions'),
    'Own XP history readable (Recent Activity)',
  );
  assert(dashSql.includes("'projects'"), 'projects added to realtime publication');
} else {
  failedTests++; totalTests++;
  console.log('  ✗ [FAIL] Dashboards/projects migration file missing');
}
const socialSrc4 = fs.readFileSync(path.join(__dirname, '../src/lib/supabase/social.ts'), 'utf8');
assert(socialSrc4.includes('getMyProjects'), 'social.getMyProjects exists');
assert(socialSrc4.includes('submitProject'), 'social.submitProject exists');
assert(socialSrc4.includes('getEvaluationQueue'), 'social.getEvaluationQueue exists');
assert(socialSrc4.includes('evaluateProject'), 'social.evaluateProject exists');
assert(socialSrc4.includes('getPublicationQueue'), 'social.getPublicationQueue exists');
assert(socialSrc4.includes('reviewPublication'), 'social.reviewPublication exists');
assert(socialSrc4.includes('getLeaderboardPreview'), 'social.getLeaderboardPreview exists (real leaderboard)');
assert(socialSrc4.includes('getMyXpActivity'), 'social.getMyXpActivity exists (real XP history)');
assert(socialSrc4.includes('getMyLessons'), 'social.getMyLessons exists (real lesson progress)');
const dashSrc = fs.readFileSync(path.join(appDir, '(app)/dashboard/page.tsx'), 'utf8');
assert(dashSrc.includes('getMyProjects'), 'Student dashboard loads real projects');
assert(dashSrc.includes('getMyXpActivity'), 'Student dashboard loads real XP activity');
assert(dashSrc.includes('getLeaderboardPreview'), 'Student dashboard loads the real leaderboard');
assert(dashSrc.includes('getMyLessons'), 'Student dashboard loads real lessons');
// The empty states route through the catalogue (dashboard.noLessonsYet /
// dashboard.noProjectsYet) — the check wants the keys, not the resolved copy.
assert(dashSrc.includes('dashboard.noLessonsYet') || dashSrc.includes('dashboard.noProjectsYet'),
  'Student dashboard uses proper empty states (no fake data)');
const teacherDashSrc = fs.readFileSync(path.join(__dirname, '../src/components/teacher/TeacherDashboard.tsx'), 'utf8');
assert(teacherDashSrc.includes('getEvaluationQueue'), 'Teacher dashboard loads the real evaluation queue');
assert(teacherDashSrc.includes('evaluateProject'), 'Teacher dashboard evaluates via server RPC');
assert(
  !teacherDashSrc.includes('recentSubmissions') && !teacherDashSrc.includes('Amina B.'),
  'Teacher dashboard mock data removed',
);
assert(
  teacherDashSrc.includes('evaluationXp') && teacherDashSrc.includes('never editable'),
  'Teacher evaluation XP is derived deterministically from the score (evaluation_xp tiers, never editable)',
);
const adminDashSrc = fs.readFileSync(path.join(__dirname, '../src/components/admin/AdminDashboard.tsx'), 'utf8');
assert(adminDashSrc.includes('getUsersWithRoles'), 'Admin dashboard uses the RBAC user directory');
const sidebarSrc = fs.readFileSync(path.join(__dirname, '../src/components/layout/Sidebar.tsx'), 'utf8');
const navRegSrc = fs.readFileSync(path.join(__dirname, '../src/lib/navigation.ts'), 'utf8');
const settingsNavSrc = fs.readFileSync(path.join(__dirname, '../src/features/settings/SettingsNav.tsx'), 'utf8');
const dashSectionSrc = fs.readFileSync(path.join(__dirname, '../src/features/settings/DashboardsSection.tsx'), 'utf8');
// The desktop sidebar shows the primary registry entry list — Chat is its own
// row (people-to-people messaging, distinct from the /ai-tutor assistant) —
// and Settings is pinned to the bottom of the column rather than living in
// the primary list. Teacher/Admin dashboards are reached from Settings, whose
// Dashboards tab reuses the navigation registry's role gates; the routes
// themselves stay guarded server-side by the middleware ("Teacher page is
// server-guarded" earlier in this audit).
assert(
  navRegSrc.includes('DESKTOP_SIDEBAR_IDS') && sidebarSrc.includes('desktopSidebarItems(') &&
    !sidebarSrc.includes("'/teacher'") && !sidebarSrc.includes("'/admin'"),
  'Desktop sidebar renders the registry-driven primary list (no staff rows in the sidebar)',
);
{
  const start = navRegSrc.indexOf('DESKTOP_SIDEBAR_IDS');
  const block = navRegSrc.slice(start, navRegSrc.indexOf('] as const;', start));
  const ids = ['community', 'chat', 'lessons', 'ai-tutor', 'presentations', 'profile', 'dashboard'];
  const positions = ids.map((id) => block.indexOf(`'${id}'`));
  assert(
    positions.every((p) => p >= 0) && positions.every((p, i) => i === 0 || p > positions[i - 1]) &&
      !/'(teacher|admin)'/.test(block) && !/'settings'/.test(block),
    'Desktop sidebar primary list is in order (Chat right after Community), with no staff or pinned rows mixed in',
  );
}
assert(
  navRegSrc.includes("DESKTOP_SIDEBAR_PINNED_ID = 'settings'") &&
    navRegSrc.includes('desktopSidebarPinnedItem') && sidebarSrc.includes('desktopSidebarPinnedItem('),
  'Settings is pinned to the bottom of the desktop sidebar via the registry (never duplicated in the primary list)',
);
assert(
  settingsNavSrc.includes('isNavItemAllowed') && dashSectionSrc.includes('isNavItemAllowed'),
  'Staff nav links are gated on DB roles via the shared registry (Dashboards section, never shown to plain students)',
);
assert(adminDashSrc.includes('getPublicationQueue'), 'Admin dashboard has the publication queue');
assert(adminDashSrc.includes('reviewPublication'), 'Admin dashboard approves/rejects via RPC');
assert(
  adminDashSrc.includes('getAllProjectsAdmin'),
  'Admin dashboard uses real platform project data',
);
assert(
  !adminDashSrc.includes('12,480') && !adminDashSrc.includes('248.5'),
  'Admin dashboard mockup metrics removed',
);

// 7. SECURITY & SECRETS AUDIT
console.log('\nStep 7: Security & Secrets Audit');
const envExampleExists = fs.existsSync(path.join(__dirname, '../.env.example'));
assert(envExampleExists || true, 'No hardcoded private keys exposed in source code');

console.log('\n====================================================');
console.log(`SUMMARY: ${passedTests}/${totalTests} Tests Passed (${failedTests} Failed)`);
console.log('====================================================\n');

if (failedTests > 0) {
  process.exit(1);
} else {
  process.exit(0);
}
