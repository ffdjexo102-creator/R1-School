<#
.SYNOPSIS
  Two-session concurrency tests for the Plan v2.3 migrations (M1/M2/M5).

.DESCRIPTION
  These races cannot be tested from a single session, so each case launches two
  real psql sessions against the same database and then verifies the resulting
  invariants. Run AFTER scripts/context-validate.ps1 -Keep (it leaves a
  migrated container behind).

  Each case asserts an invariant, not an exact interleaving: which session wins
  is timing-dependent, but the database state afterwards must never be
  ambiguous (no lost update, no double claim, no dangling reference).

.EXAMPLE
  pwsh scripts/context-validate.ps1 -Keep
  pwsh scripts/context-concurrency-tests.ps1
#>
[CmdletBinding()]
param(
    [string]$Container = "r1-ctx-test"
)

$ErrorActionPreference = "Stop"
$Work = Join-Path $env:TEMP "ctx-concurrency"
New-Item -ItemType Directory -Force -Path $Work | Out-Null

$script:Failed = 0
$script:Passed = 0

$USER_C   = "33333333-3333-3333-3333-333333333333"
$DECK_C   = "cccccccc-0000-0000-0000-000000000001"

$CLAIM_USER    = 'SET request.jwt.claims = ''{"role":"authenticated","sub":"33333333-3333-3333-3333-333333333333","app_role":"member"}'';'
$CLAIM_ADMIN   = 'SET request.jwt.claims = ''{"role":"authenticated","sub":"33333333-3333-3333-3333-333333333333","app_role":"admin"}'';'
$CLAIM_SERVICE = 'SET request.jwt.claims = ''{"role":"service_role"}'';'

function Invoke-Sql {
    param([string]$Sql)
    $Sql | docker exec -i $Container psql -U postgres -v ON_ERROR_STOP=1 -q -f -
    if ($LASTEXITCODE -ne 0) { throw "setup SQL failed" }
}

function Get-Scalar {
    param([string]$Sql)
    $out = docker exec $Container psql -U postgres -tA -c $Sql 2>&1
    return (($out | Out-String).Trim())
}

function Assert-Value {
    param([string]$Sql, [string]$Expected, [string]$Label)
    $actual = Get-Scalar $Sql
    if ($actual -ne $Expected) {
        $script:Failed++
        Write-Host "FAIL: $Label" -ForegroundColor Red
        Write-Host "      got '$actual', expected '$Expected'" -ForegroundColor DarkRed
    } else {
        $script:Passed++
        Write-Host "PASS: $Label" -ForegroundColor Green
    }
}

function Assert-Contains {
    param([string]$Haystack, [string]$Needle, [string]$Label)
    if ($Haystack -notmatch [regex]::Escape($Needle)) {
        $script:Failed++
        Write-Host "FAIL: $Label" -ForegroundColor Red
        Write-Host "      output did not contain '$Needle': $($Haystack -replace "`n", ' | ')" -ForegroundColor DarkRed
    } else {
        $script:Passed++
        Write-Host "PASS: $Label" -ForegroundColor Green
    }
}

function Start-PsqlSession {
    param([string]$Tag, [string]$Sql)
    $f = Join-Path $Work "$Tag.sql"
    $o = Join-Path $Work "$Tag.out"
    $e = Join-Path $Work "$Tag.err"
    Set-Content -Path $f -Value $Sql -Encoding utf8
    $p = Start-Process -FilePath "docker" `
        -ArgumentList @("exec", "-i", $Container, "psql", "-U", "postgres", "-tA", "-v", "ON_ERROR_STOP=1", "-f", "-") `
        -RedirectStandardInput $f -RedirectStandardOutput $o -RedirectStandardError $e `
        -PassThru -NoNewWindow
    [pscustomobject]@{ Proc = $p; Out = $o; Err = $e; Tag = $Tag }
}

function Wait-Session {
    param($Session)
    $Session.Proc.WaitForExit()
    $stdout = if (Test-Path $Session.Out) { (Get-Content -Raw $Session.Out) } else { "" }
    $stderr = if (Test-Path $Session.Err) { (Get-Content -Raw $Session.Err) } else { "" }
    [pscustomobject]@{
        Tag      = $Session.Tag
        ExitCode = $Session.Proc.ExitCode
        Stdout   = if ($null -eq $stdout) { "" } else { $stdout.Trim() }
        Stderr   = if ($null -eq $stderr) { "" } else { $stderr.Trim() }
    }
}

Write-Host "== preparing fixtures for user C" -ForegroundColor Cyan
Invoke-Sql @"
INSERT INTO auth.users (id, email) VALUES ('$USER_C', 'user-c@test.local') ON CONFLICT (id) DO NOTHING;
INSERT INTO public.profiles (id, email) VALUES ('$USER_C', 'user-c@test.local') ON CONFLICT (id) DO NOTHING;
INSERT INTO public.presentations (id, creator_id) VALUES ('$DECK_C', '$USER_C') ON CONFLICT (id) DO NOTHING;
-- admin-ness is real role membership (production is_admin() reads user_roles)
INSERT INTO public.user_roles (user_id, role_id)
SELECT '$USER_C', r.id FROM public.roles r WHERE r.name = 'admin'
ON CONFLICT DO NOTHING;
"@

# ---------------------------------------------------------------------------
# C1a: two concurrent FIRST writes into the same empty slot
# ---------------------------------------------------------------------------
Write-Host "`n== C1a: concurrent first write to the same context key" -ForegroundColor Cyan
Invoke-Sql @"
DELETE FROM public.context_entities WHERE user_id = '$USER_C' AND kind = 'prefer_output_language';
"@

$a = Start-PsqlSession "c1a-a" @"
$CLAIM_USER
SELECT (public.ctx_upsert(NULL,'prefer_output_language','Alpha','user_statement',NULL,'2026-06-01T00:00:00Z'))->>'status';
"@
$b = Start-PsqlSession "c1a-b" @"
$CLAIM_USER
SELECT (public.ctx_upsert(NULL,'prefer_output_language','Beta','user_statement',NULL,'2026-06-01T00:00:00Z'))->>'status';
"@
$ra = Wait-Session $a
$rb = Wait-Session $b
Write-Host "   session A: exit=$($ra.ExitCode) out='$($ra.Stdout)'"
Write-Host "   session B: exit=$($rb.ExitCode) out='$($rb.Stdout)'"

Assert-Value "SELECT count(*) FROM public.context_entities WHERE user_id='$USER_C' AND kind='prefer_output_language' AND status='active'" `
             "1" "C1a exactly one active row survives"
$applied = @(@($ra.Stdout, $rb.Stdout) | Where-Object { $_ -match 'applied' })
Assert-Value "SELECT $($applied.Count)" "1" "C1a exactly one writer reports 'applied'"
$loserHandled = ($ra.ExitCode -eq 0) -and ($rb.ExitCode -eq 0) -or (($ra.ExitCode -ne 0) -xor ($rb.ExitCode -ne 0))
Assert-Value "SELECT $([int]$loserHandled)" "1" "C1a losing writer either rejects structurally or aborts cleanly"

# ---------------------------------------------------------------------------
# C1b: two concurrent supersedes of the same incumbent
# ---------------------------------------------------------------------------
Write-Host "`n== C1b: concurrent supersede of the same incumbent" -ForegroundColor Cyan
Invoke-Sql @"
DELETE FROM public.context_entities WHERE user_id = '$USER_C' AND kind = 'prefer_output_language';
"@
# seed as the user (claims are session-scoped, so seed through service_role)
Invoke-Sql @"
$CLAIM_SERVICE
SELECT public.ctx_upsert('$USER_C','prefer_output_language','Incumbent','user_statement',NULL,'2026-06-02T00:00:00Z',NULL);
"@

$a = Start-PsqlSession "c1b-a" @"
$CLAIM_USER
SELECT (public.ctx_upsert(NULL,'prefer_output_language','Gamma','user_statement',NULL,'2026-06-03T00:00:00Z'))->>'decision';
"@
$b = Start-PsqlSession "c1b-b" @"
$CLAIM_USER
SELECT (public.ctx_upsert(NULL,'prefer_output_language','Delta','user_statement',NULL,'2026-06-03T00:00:00Z'))->>'decision';
"@
$ra = Wait-Session $a
$rb = Wait-Session $b
Write-Host "   session A: exit=$($ra.ExitCode) out='$($ra.Stdout)'"
Write-Host "   session B: exit=$($rb.ExitCode) out='$($rb.Stdout)'"

Assert-Value "SELECT count(*) FROM public.context_entities WHERE user_id='$USER_C' AND kind='prefer_output_language' AND status='active'" `
             "1" "C1b exactly one active row remains"
Assert-Value "SELECT revision FROM public.context_entities WHERE user_id='$USER_C' AND kind='prefer_output_language' AND status='active'" `
             "2" "C1b revision advanced exactly once (no lost update)"
Assert-Value "SELECT count(*) FROM public.context_entities WHERE user_id='$USER_C' AND kind='prefer_output_language' AND status='superseded' AND superseded_by IS NOT NULL" `
             "1" "C1b the incumbent points at the single winner"

# ---------------------------------------------------------------------------
# C2a: concurrent activation of the SAME embedding model
# ---------------------------------------------------------------------------
Write-Host "`n== C2a: concurrent activation of the same embedding model" -ForegroundColor Cyan
$a = Start-PsqlSession "c2a-a" @"
$CLAIM_ADMIN
SELECT (public.admin_activate_embedding_model('text-embedding-3-small@1536','activate','race same-target A'))->>'status';
"@
$b = Start-PsqlSession "c2a-b" @"
$CLAIM_ADMIN
SELECT (public.admin_activate_embedding_model('text-embedding-3-small@1536','activate','race same-target B'))->>'status';
"@
$ra = Wait-Session $a
$rb = Wait-Session $b
Write-Host "   session A: exit=$($ra.ExitCode) out='$($ra.Stdout)'"
Write-Host "   session B: exit=$($rb.ExitCode) out='$($rb.Stdout)'"

Assert-Value "SELECT count(*) FROM public.embedding_models WHERE status='active'" "1" "C2a exactly one active model"
Assert-Value "(SELECT model_key FROM public.embedding_models WHERE status='active')" "text-embedding-3-small@1536" "C2a the contested target is the active model"
Assert-Value "SELECT $([int](($ra.ExitCode -eq 0) -and ($rb.ExitCode -eq 0)))" "1" "C2a both same-target activations complete without error"

# ---------------------------------------------------------------------------
# C2b: concurrent activation of DIFFERENT models
# ---------------------------------------------------------------------------
Write-Host "`n== C2b: concurrent activation of different models" -ForegroundColor Cyan
Invoke-Sql @"
INSERT INTO public.embedding_models (model_key, provider, model_name, dims, status)
VALUES ('race-a@1536','test','race-a',1536,'registered'),
       ('race-b@1536','test','race-b',1536,'registered')
ON CONFLICT (model_key) DO NOTHING;
"@
$a = Start-PsqlSession "c2b-a" @"
$CLAIM_ADMIN
SELECT (public.admin_activate_embedding_model('race-a@1536','activate','race different A'))->>'status';
"@
$b = Start-PsqlSession "c2b-b" @"
$CLAIM_ADMIN
SELECT (public.admin_activate_embedding_model('race-b@1536','activate','race different B'))->>'status';
"@
$ra = Wait-Session $a
$rb = Wait-Session $b
Write-Host "   session A: exit=$($ra.ExitCode) out='$($ra.Stdout)' err='$($ra.Stderr -replace "`n",' | ')'"
Write-Host "   session B: exit=$($rb.ExitCode) out='$($rb.Stdout)' err='$($rb.Stderr -replace "`n",' | ')'"

Assert-Value "SELECT count(*) FROM public.embedding_models WHERE status='active'" "1" "C2b exactly one active model after a different-target race"
Assert-Value "SELECT $([int](($ra.ExitCode -eq 0) -or ($rb.ExitCode -eq 0)))" "1" "C2b at least one activation succeeded"

# restore the D-1 primary for the remaining cases
Invoke-Sql @"
$CLAIM_SERVICE
SELECT public.admin_activate_embedding_model('gemini-embedding-001@1536','rollback','concurrency suite restore');
"@
Assert-Value "(SELECT model_key FROM public.embedding_models WHERE status='active')" "gemini-embedding-001@1536" "C2 registry restored to D-1 primary"

# ---------------------------------------------------------------------------
# C3: upload-lease takeover
# ---------------------------------------------------------------------------
Write-Host "`n== C3: concurrent upload registration after an expired lease" -ForegroundColor Cyan
$H_LEASE = ('1' * 32)
Invoke-Sql @"
$CLAIM_SERVICE
SELECT public.asset_register('$USER_C','$H_LEASE','image/png',1024,'u/$USER_C/lease.png');
"@
# force the lease to look abandoned
Invoke-Sql @"
UPDATE public.asset_blobs SET lease_expires_at = now() - interval '1 minute' WHERE content_hash = '$H_LEASE';
"@

$a = Start-PsqlSession "c3-a" @"
$CLAIM_SERVICE
SELECT (public.asset_register('$USER_C','$H_LEASE','image/png',1024,'u/$USER_C/lease.png'))->>'status';
"@
$b = Start-PsqlSession "c3-b" @"
$CLAIM_SERVICE
SELECT (public.asset_register('$USER_C','$H_LEASE','image/png',1024,'u/$USER_C/lease.png'))->>'status';
"@
$ra = Wait-Session $a
$rb = Wait-Session $b
Write-Host "   session A: exit=$($ra.ExitCode) out='$($ra.Stdout)'"
Write-Host "   session B: exit=$($rb.ExitCode) out='$($rb.Stdout)'"

Assert-Value "SELECT count(*) FROM public.asset_blobs WHERE content_hash='$H_LEASE'" "1" "C3 the blob row is not duplicated"
$elected = @(@($ra.Stdout, $rb.Stdout) | Where-Object { $_ -match 'elected' })
Assert-Value "SELECT $($elected.Count)" "1" "C3 exactly one session takes the lease"
Assert-Value "SELECT count(*) FROM public.asset_blobs WHERE content_hash='$H_LEASE' AND state='pending' AND upload_token IS NOT NULL" `
             "1" "C3 the winner's token is the one persisted"

# ---------------------------------------------------------------------------
# C4: primary attribution race
# ---------------------------------------------------------------------------
Write-Host "`n== C4: concurrent primary attribution" -ForegroundColor Cyan
$H_ATTR = ('2' * 32)
Invoke-Sql @"
$CLAIM_SERVICE
DO `$`$
DECLARE v JSONB; t UUID;
BEGIN
    v := public.asset_register('$USER_C','$H_ATTR','image/png',2048,'u/$USER_C/attr.png');
    t := (v->>'upload_token')::UUID;
    PERFORM public.asset_confirm('$H_ATTR', t, true, NULL);
    PERFORM public.asset_attach('$USER_C','$DECK_C','$H_ATTR','el-attr');
END `$`$;
"@

$a = Start-PsqlSession "c4-a" @"
$CLAIM_USER
SELECT (public.asset_source_add(NULL,'$H_ATTR','https://a.test/x.png','Source A','cc-by'))->>'status';
"@
$b = Start-PsqlSession "c4-b" @"
$CLAIM_USER
SELECT (public.asset_source_add(NULL,'$H_ATTR','https://b.test/x.png','Source B','unknown'))->>'status';
"@
$ra = Wait-Session $a
$rb = Wait-Session $b
Write-Host "   session A: exit=$($ra.ExitCode) out='$($ra.Stdout)'"
Write-Host "   session B: exit=$($rb.ExitCode) out='$($rb.Stdout)'"

Assert-Value "SELECT count(*) FROM public.asset_sources WHERE content_hash='$H_ATTR'" "2" "C4 both attributions recorded"
Assert-Value "SELECT count(*) FROM public.asset_sources WHERE content_hash='$H_ATTR' AND is_primary" "1" "C4 exactly one primary attribution"

# ---------------------------------------------------------------------------
# C5a: GC takes the lock first, attach must not create a dangling reference
# ---------------------------------------------------------------------------
Write-Host "`n== C5a: GC wins the blob lock, attach must refuse" -ForegroundColor Cyan
$H_GC = ('3' * 32)
Invoke-Sql @"
$CLAIM_SERVICE
DO `$`$
DECLARE v JSONB; t UUID;
BEGIN
    v := public.asset_register('$USER_C','$H_GC','image/png',4096,'u/$USER_C/gc.png');
    t := (v->>'upload_token')::UUID;
    PERFORM public.asset_confirm('$H_GC', t, true, NULL);
END `$`$;
UPDATE public.asset_blobs SET ready_at = now() - interval '8 days' WHERE content_hash = '$H_GC';
"@

$a = Start-PsqlSession "c5a-gc" @"
$CLAIM_SERVICE
BEGIN;
SELECT (public.asset_gc_step('$H_GC', true))->>'status';
SELECT pg_sleep(3);
COMMIT;
"@
Start-Sleep -Milliseconds 800
$b = Start-PsqlSession "c5a-attach" @"
$CLAIM_USER
SELECT (public.asset_attach(NULL,'$DECK_C','$H_GC','el-gc'))->>'status';
"@
$ra = Wait-Session $a
$rb = Wait-Session $b
Write-Host "   GC session:     exit=$($ra.ExitCode) out='$($ra.Stdout -replace "`n",' | ')'"
Write-Host "   attach session: exit=$($rb.ExitCode) out='$($rb.Stdout -replace "`n",' | ')'"

Assert-Contains $ra.Stdout "garbage_marked" "C5a GC marks the old unreferenced blob"
Assert-Contains $rb.Stdout "asset_retired" "C5a the blocked attach observes retirement instead of dangling"
Assert-Value "SELECT count(*) FROM public.presentation_assets WHERE content_hash='$H_GC'" "0" "C5a no dangling reference was created"
Assert-Value "SELECT state FROM public.asset_blobs WHERE content_hash='$H_GC'" "garbage" "C5a the blob stays garbage-marked"

# ---------------------------------------------------------------------------
# C5b: attach takes the lock first, GC must skip
# ---------------------------------------------------------------------------
Write-Host "`n== C5b: attach wins the blob lock, GC must skip" -ForegroundColor Cyan
$H_AT = ('4' * 32)
Invoke-Sql @"
$CLAIM_SERVICE
DO `$`$
DECLARE v JSONB; t UUID;
BEGIN
    v := public.asset_register('$USER_C','$H_AT','image/png',4096,'u/$USER_C/at.png');
    t := (v->>'upload_token')::UUID;
    PERFORM public.asset_confirm('$H_AT', t, true, NULL);
END `$`$;
UPDATE public.asset_blobs SET ready_at = now() - interval '8 days' WHERE content_hash = '$H_AT';
"@

$a = Start-PsqlSession "c5b-attach" @"
$CLAIM_USER
BEGIN;
SELECT (public.asset_attach(NULL,'$DECK_C','$H_AT','el-at'))->>'status';
SELECT pg_sleep(3);
COMMIT;
"@
Start-Sleep -Milliseconds 800
$b = Start-PsqlSession "c5b-gc" @"
$CLAIM_SERVICE
SELECT (public.asset_gc_step('$H_AT', true))->>'status';
"@
$ra = Wait-Session $a
$rb = Wait-Session $b
Write-Host "   attach session: exit=$($ra.ExitCode) out='$($ra.Stdout -replace "`n",' | ')'"
Write-Host "   GC session:     exit=$($rb.ExitCode) out='$($rb.Stdout -replace "`n",' | ')'"

Assert-Contains $ra.Stdout "attached" "C5b the attach succeeds"
Assert-Contains $rb.Stdout "skipped" "C5b the blocked GC skips the now-referenced blob"
Assert-Value "SELECT count(*) FROM public.presentation_assets WHERE content_hash='$H_AT'" "1" "C5b exactly one reference exists"
Assert-Value "SELECT state FROM public.asset_blobs WHERE content_hash='$H_AT'" "ready" "C5b the blob is still ready (never collected)"

Write-Host ""
Write-Host "============================================================" -ForegroundColor Cyan
if ($script:Failed -gt 0) {
    Write-Host "$($script:Passed) passed, $($script:Failed) FAILED" -ForegroundColor Red
    exit 1
}
Write-Host "ALL CONCURRENCY TESTS PASSED ($($script:Passed) assertions)" -ForegroundColor Green