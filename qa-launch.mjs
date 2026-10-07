import { chromium } from 'playwright';

const BASE = 'http://localhost:3000';
const ADMIN = { email: 'qa-promo-admin-1791296994667@r1-qa.test', pass: 'Qa-Promo-Passw0rd!' };
const STUDENT = { email: 'qa-promo-student-1791296994667@r1-qa.test', pass: 'Qa-Promo-Passw0rd!' };
const MSG = 'R1 University Launch — This plan is free during the launch period.';

const results = [];
function check(name, cond, detail = '') {
  results.push({ name, pass: !!cond, detail });
  console.log(`${cond ? 'PASS' : 'FAIL'} | ${name}${detail ? ' :: ' + detail : ''}`);
}

async function login(page, user) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    await page.goto(`${BASE}/auth/login`, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.locator('input[placeholder="you@example.com"]').waitFor({ state: 'visible', timeout: 60000 });
    await page.waitForTimeout(3000);
    await page.fill('input[placeholder="you@example.com"]', user.email);
    await page.fill('input[placeholder="Enter your password"]', user.pass);
    await page.click('button[type="submit"]');
    try {
      await page.waitForURL((u) => !u.pathname.includes('/login'), { timeout: 20000 });
      await page.waitForTimeout(4000);
      if (!page.url().includes('/login')) return;
    } catch {
      console.log(`  (login attempt ${attempt} did not redirect)`);
    }
  }
  throw new Error(`login failed for ${user.email} — still on ${page.url()}`);
}

const browser = await chromium.launch({ args: ['--no-sandbox'] });

try {
  // ------------------------------------------------------------------
  // 1. Admin enables the 21-day launch window
  // ------------------------------------------------------------------
  const adminCtx = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  const admin = await adminCtx.newPage();
  admin.on('dialog', (d) => d.accept());
  await login(admin, ADMIN);

  await admin.goto(`${BASE}/admin`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  await admin.waitForTimeout(3000);
  await admin.getByRole('tab', { name: 'Launch Access' }).waitFor({ state: 'visible', timeout: 60000 });
  await admin.getByRole('tab', { name: 'Launch Access' }).click();
  const sw = admin.getByRole('switch', { name: 'Enable global free launch access' });
  await sw.waitFor({ state: 'visible', timeout: 30000 });
  await admin.waitForTimeout(1500);
  await admin.screenshot({ path: 'qa-shots/launch-01-admin-initial.png' });

  check('admin panel renders the launch switch', (await sw.count()) === 1);

  const wasEnabled = (await sw.getAttribute('aria-checked')) === 'true';
  if (!wasEnabled) {
    await sw.click();
    await admin.waitForTimeout(800);
  }

  const [saveResp] = await Promise.all([
    admin.waitForResponse(
      (r) => r.url().includes('/api/admin/launch-access') && r.request().method() === 'PUT'
    ),
    admin.getByRole('button', { name: 'Save launch access' }).click(),
  ]);
  check('admin PUT /api/admin/launch-access -> 200', saveResp.status() === 200, `status=${saveResp.status()}`);
  const saved = await saveResp.json();
  console.log('  saved.launchAccess =', JSON.stringify(saved?.launchAccess));
  check('saved config is enabled', saved?.launchAccess?.enabled === true, `enabled=${saved?.launchAccess?.enabled}`);
  check(
    'saved window is 21 days and defaults to the 3 paid plans',
    saved?.launchAccess?.planIds?.join(',') === 'MAX,X-MAX,ULTRA MAX' &&
      (Date.parse(saved.launchAccess.endAt) - Date.parse(saved.launchAccess.startAt)) / 86400000 > 20.9,
    `plans=${saved?.launchAccess?.planIds} spanDays=${
      saved?.launchAccess
        ? (Date.parse(saved.launchAccess.endAt) - Date.parse(saved.launchAccess.startAt)) / 86400000
        : 'n/a'
    }`
  );
  check('saved row records the admin who changed it', Boolean(saved?.launchAccess?.updatedBy), `updatedBy=${saved?.launchAccess?.updatedBy}`);
  await admin.waitForTimeout(2500);
  await admin.screenshot({ path: 'qa-shots/launch-02-admin-enabled.png' });

  let pub = null;
  for (let i = 0; i < 5; i++) {
    pub = await (await admin.request.get(`${BASE}/api/launch-access`)).json();
    if (pub.active) break;
    console.log(`  public status not active yet (attempt ${i + 1}): ${JSON.stringify(pub)}`);
    await admin.waitForTimeout(2000);
  }
  console.log('  public status =', JSON.stringify(pub));
  check('public status endpoint reports the window as active', pub.active === true && pub.available === true, JSON.stringify(pub));
  check('public status endpoint lists exactly the 3 paid plans', pub.planIds?.join(',') === 'MAX,X-MAX,ULTRA MAX', String(pub.planIds));
  const windowEnd = saved.launchAccess.endAt;

  // ------------------------------------------------------------------
  // 2. Student sees the free launch UI and activates MAX without payment
  // ------------------------------------------------------------------
  const userCtx = await browser.newContext({ viewport: { width: 1440, height: 960 } });
  const stu = await userCtx.newPage();
  stu.on('dialog', (d) => d.accept());
  await login(stu, STUDENT);

  await stu.goto(`${BASE}/plans`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  const maxCard = stu.locator('[aria-labelledby="plan-MAX-name"]');
  try {
    await maxCard.first().waitFor({ state: 'visible', timeout: 60000 });
  } catch {
    console.log(`  (plan cards never appeared) url=${stu.url()}`);
    await stu.screenshot({ path: 'qa-shots/launch-debug-plans.png', fullPage: true });
    throw new Error(`plan cards not found on ${stu.url()}`);
  }
  await stu.waitForTimeout(5000);
  await stu.screenshot({ path: 'qa-shots/launch-03-plans-free.png', fullPage: true });
  check('MAX card shows 0 DH', (await maxCard.getByText('0 DH', { exact: true }).count()) === 1);
  check('MAX card shows the launch pricing line', (await maxCard.getByText(/Free during the launch period/).count()) === 1);
  check('MAX CTA is "Activate free"', (await maxCard.getByRole('button', { name: 'Activate free' }).count()) === 1);
  check(
    'explicit launch message rendered verbatim',
    (await stu.getByText(MSG, { exact: true }).count()) >= 1
  );
  check('all three paid cards offer a free activation', (await stu.getByRole('button', { name: 'Activate free' }).count()) === 3, `count=${await stu.getByRole('button', { name: 'Activate free' }).count()}`);

  const [claimResp] = await Promise.all([
    stu.waitForResponse(
      (r) => r.url().includes('/api/plans/select') && r.request().method() === 'POST'
    ),
    maxCard.getByRole('button', { name: 'Activate free' }).click(),
  ]);
  const claimBody = await claimResp.json();
  check('MAX activation -> 200 without payment', claimResp.status() === 200, `status=${claimResp.status()} body=${JSON.stringify(claimBody).slice(0, 200)}`);
  check('activation requires no payment and costs 0', claimBody.requiresPayment === false && claimBody.priceCents === 0, JSON.stringify({ rp: claimBody.requiresPayment, pc: claimBody.priceCents }));
  check('activation returns the exact launch message', claimBody.message === MSG, String(claimBody.message));
  check('grant carries access_expires_at = window end', claimBody.launchAccess?.accessExpiresAt === windowEnd, `expiry=${claimBody.launchAccess?.accessExpiresAt} windowEnd=${windowEnd}`);
  check('no payment page opened', !stu.url().includes('payment') && !stu.url().includes('checkout'), stu.url());
  await stu.waitForTimeout(3000);
  await stu.screenshot({ path: 'qa-shots/launch-04-after-claim.png', fullPage: true });

  const me = await (await stu.request.get(`${BASE}/api/plans/me`)).json();
  check('entitlement is active MAX', me.entitlement?.plan === 'MAX' && me.entitlement?.status === 'active', JSON.stringify(me.entitlement));
  check('entitlement provenance is global_launch_access', me.entitlement?.source === 'global_launch_access', String(me.entitlement?.source));
  check('entitlement expiry matches the window', me.entitlement?.accessExpiresAt === windowEnd, String(me.entitlement?.accessExpiresAt));
  check('server exposes launch status to the plans API', me.launchAccess?.active === true, JSON.stringify(me.launchAccess));

  // Repeat claim is idempotent
  const again = await stu.request.post(`${BASE}/api/plans/select`, {
    data: { plan: 'MAX', billingPeriod: 'monthly' },
  });
  const againBody = await again.json();
  check('repeat claim is idempotent (200, alreadyGranted)', again.status() === 200 && againBody.launchAccess?.alreadyGranted === true, `status=${again.status()} ${JSON.stringify(againBody.launchAccess)}`);
  check('repeat claim does not extend expiry', againBody.launchAccess?.accessExpiresAt === windowEnd, String(againBody.launchAccess?.accessExpiresAt));

  // Admin panel reflects the active grant
  await admin.reload({ waitUntil: 'domcontentloaded', timeout: 60000 });
  await admin.waitForTimeout(3000);
  await admin.getByRole('tab', { name: 'Launch Access' }).waitFor({ state: 'visible', timeout: 60000 });
  await admin.getByRole('tab', { name: 'Launch Access' }).click();
  await admin.waitForTimeout(2500);
  const panelText = await admin.getByRole('switch', { name: 'Enable global free launch access' }).isVisible();
  check('admin switch still visible after reload', panelText);
  const activeUsersText = await admin.getByText(/currently on launch access|active (users|grants)/i).count();
  await admin.screenshot({ path: 'qa-shots/launch-05-admin-active-users.png' });

  // ------------------------------------------------------------------
  // 3. Admin disables -> paid flow returns, client claims are refused
  // ------------------------------------------------------------------
  await admin.getByRole('switch', { name: 'Enable global free launch access' }).click();
  await admin.waitForTimeout(800);
  const [save2] = await Promise.all([
    admin.waitForResponse(
      (r) => r.url().includes('/api/admin/launch-access') && r.request().method() === 'PUT'
    ),
    admin.getByRole('button', { name: 'Save launch access' }).click(),
  ]);
  check('disabling saves cleanly', save2.status() === 200, `status=${save2.status()}`);
  const saved2 = await save2.json();
  check('disabled save persisted enabled=false', saved2?.launchAccess?.enabled === false, `enabled=${saved2?.launchAccess?.enabled}`);
  await admin.waitForTimeout(2000);
  await admin.screenshot({ path: 'qa-shots/launch-06-admin-disabled.png' });

  let pub2 = null;
  for (let i = 0; i < 5; i++) {
    pub2 = await (await stu.request.get(`${BASE}/api/launch-access`)).json();
    if (!pub2.active) break;
    await stu.waitForTimeout(2000);
  }
  check('public status endpoint reports the window inactive', pub2.active === false, JSON.stringify(pub2));

  await stu.goto(`${BASE}/plans`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  const maxCard2 = stu.locator('[aria-labelledby="plan-MAX-name"]');
  await maxCard2.first().waitFor({ state: 'visible', timeout: 60000 });
  await stu.waitForTimeout(5000);
  await stu.screenshot({ path: 'qa-shots/launch-07-plans-paid-again.png', fullPage: true });
  check('MAX card back to "Current plan" (no free CTA)', (await maxCard2.getByRole('button', { name: 'Current plan' }).count()) === 1);
  check('no "Activate free" buttons left on the page', (await stu.getByRole('button', { name: 'Activate free' }).count()) === 0);

  // Client-supplied launch verdict cannot buy anything once the window is closed
  const injected = await stu.request.post(`${BASE}/api/plans/select`, {
    data: {
      plan: 'X-MAX',
      billingPeriod: 'monthly',
      active: true,
      status: 'active',
      requiresPayment: false,
      priceCents: 0,
      source: 'global_launch_access',
      accessExpiresAt: '2099-01-01T00:00:00.000Z',
      launchAccess: true,
    },
  });
  const injectedBody = await injected.json();
  check('injected launch claims refused with 402', injected.status() === 402 && injectedBody.code === 'payment_required', `status=${injected.status()} ${JSON.stringify(injectedBody).slice(0, 160)}`);

  const me2 = await (await stu.request.get(`${BASE}/api/plans/me`)).json();
  check('student entitlement untouched by the refused attempt', me2.entitlement?.plan === 'MAX' && me2.entitlement?.accessExpiresAt === windowEnd, JSON.stringify(me2.entitlement));

  // Non-admin cannot change the configuration
  const forbidden = await stu.request.put(`${BASE}/api/admin/launch-access`, {
    data: { enabled: true, startAt: windowEnd, endAt: windowEnd, planIds: ['MAX'] },
  });
  check('non-admin PUT /api/admin/launch-access -> 403', forbidden.status() === 403, `status=${forbidden.status()}`);

  const forbiddenGet = await stu.request.get(`${BASE}/api/admin/launch-access`);
  check('non-admin GET /api/admin/launch-access -> 403', forbiddenGet.status() === 403, `status=${forbiddenGet.status()}`);
} finally {
  await browser.close();
}

const failed = results.filter((r) => !r.pass);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) {
  console.log('FAILURES:');
  for (const f of failed) console.log(`  - ${f.name} :: ${f.detail}`);
}
process.exit(failed.length ? 1 : 0);
