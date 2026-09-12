import { chromium } from 'playwright';
import fs from 'fs';
import path from 'path';

const widths = [375, 390, 768, 1024, 1280];
const height = 900;
const base = 'http://localhost:3000';
const paths = [
  '/', 
  '/auth/login',
  '/welcome',
  '/dashboard',
  '/lessons',
  '/chat',
  '/lab',
  '/community',
  '/profile',
  '/gamification',
  '/tower',
  '/ai-tutor',
  '/forbidden'
];

const outDir = 'screenshots/v4';
fs.mkdirSync(outDir, { recursive: true });

console.log('Launching browser via chrome channel...');
const browser = await chromium.launch({ channel: 'chrome', headless: true, args: ['--no-sandbox','--disable-setuid-sandbox'] });
console.log('Browser launched');

const results = [];

for (const w of widths) {
  console.log(`\n=== Viewport ${w}x${height} ===`);
  const context = await browser.newContext({ viewport: { width: w, height }, ignoreHTTPSErrors: true });
  const page = await context.newPage();
  // Enable console logs
  page.on('console', msg => {
    // console.log(`[${w}] console ${msg.type()}: ${msg.text()}`);
  });
  for (const p of paths) {
    const url = base + p;
    const start = Date.now();
    let status = 'unknown';
    let title = '';
    let hasViewport = false;
    let overflow = false;
    let overflowDetails = '';
    let hasXRequestId = false;
    let screenshotPath = `${outDir}/v4-${w}-${p.replace(/\//g,'_')||'root'}.png`;
    if (p === '/') screenshotPath = `${outDir}/v4-${w}-root.png`;
    try {
      const response = await page.goto(url, { waitUntil: 'load', timeout: 15000 });
      status = response ? response.status() : 'no response';
      const headers = response ? response.headers() : {};
      hasXRequestId = !!headers['x-request-id'] || !!headers['X-Request-Id'];
      title = await page.title();
      // Check viewport meta
      hasViewport = await page.evaluate(() => !!document.querySelector('meta[name="viewport"]'));
      // Check horizontal overflow: documentElement.scrollWidth > innerWidth
      const overflowCheck = await page.evaluate(() => {
        const docEl = document.documentElement;
        const body = document.body;
        const scrollWidth = Math.max(docEl.scrollWidth, body.scrollWidth);
        const clientWidth = Math.max(docEl.clientWidth, window.innerWidth);
        const hasHScroll = scrollWidth > window.innerWidth + 1;
        // Find elements that overflow
        const offenders = [];
        const all = document.querySelectorAll('*');
        for (const el of all) {
          const rect = el.getBoundingClientRect();
          if (rect.width > window.innerWidth + 2 && rect.width < 5000) { // ignore huge containers
            // Check if element is positioned and overflows
            const style = window.getComputedStyle(el);
            if (style.position !== 'fixed' && style.display !== 'none') {
              offenders.push({ tag: el.tagName, cls: el.className?.toString().slice(0,60), w: Math.round(rect.width) });
              if (offenders.length >= 3) break;
            }
          }
        }
        // Check dialogs/modals fit
        const dialogs = Array.from(document.querySelectorAll('[role="dialog"], .modal, [data-radix-portal]'));
        const dialogOverflow = dialogs.some(d => {
          const r = d.getBoundingClientRect();
          return r.width > window.innerWidth || r.height > window.innerHeight;
        });
        // Check navigation: sidebar vs bottom nav
        const sidebar = document.querySelector('aside, nav[aria-label="Sidebar"], [data-testid="sidebar"]');
        const mobileNav = document.querySelector('[data-testid="mobile-bottom-nav"], nav[class*="MobileBottomNav"], .mobile-bottom-nav');
        return { hasHScroll, scrollWidth, clientWidth, innerWidth: window.innerWidth, offenders, dialogOverflow, hasSidebar: !!sidebar, hasMobileNav: !!mobileNav };
      });
      overflow = overflowCheck.hasHScroll;
      overflowDetails = JSON.stringify(overflowCheck);
      // Take screenshot
      await page.screenshot({ path: screenshotPath, fullPage: false });
      const time = Date.now() - start;
      console.log(`${p} -> ${status} title="${title.slice(0,50)}" X-Req=${hasXRequestId} viewport=${hasViewport} overflow=${overflow} ${time}ms screenshot ${screenshotPath}`);
      results.push({ width: w, path: p, status, title, hasViewport, overflow, overflowDetails, hasXRequestId, screenshotPath, time });
    } catch (e) {
      const time = Date.now() - start;
      console.log(`${p} -> ERROR ${e.message} ${time}ms`);
      results.push({ width: w, path: p, status: 'error', error: e.message, hasViewport: false, overflow: false, hasXRequestId: false });
      // Try to screenshot error state
      try { await page.screenshot({ path: screenshotPath }); } catch {}
    }
    await page.waitForTimeout(200);
  }
  await context.close();
}

await browser.close();

console.log('\n=== SUMMARY ===');
let fails = 0;
for (const r of results) {
  if (r.status === 'error' || r.overflow) {
    console.log(`FAIL ${r.width} ${r.path} status=${r.status} overflow=${r.overflow} details=${r.overflowDetails}`);
    fails++;
  }
}
// Check RTL and math via code evaluation on one page
console.log(`\nTotal checks: ${results.length}, fails: ${fails}`);
console.log(fails===0 ? 'RESPONSIVE PASS (no overflow)' : `RESPONSIVE FAIL (${fails} overflows)`);

// Also check specific: mobile nav at 375, sidebar at 1280
const checkMobile = results.filter(r=>r.width===375 && r.path==='/').map(r=>r.overflowDetails);
console.log('Mobile 375 details sample', checkMobile[0]?.slice(0,400));

// Write JSON results
fs.writeFileSync('screenshots/v4/results.json', JSON.stringify(results, null, 2));
console.log('Results written to screenshots/v4/results.json');
