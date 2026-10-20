const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto('http://localhost:3000', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);

  // Look for elements with ink-reactive
  const allWindows = await page.$$('.ink-reactive');
  console.log('Total ink-reactive found:', allWindows.length);
  for (let i = 0; i < allWindows.length; i++) {
    const kicker = await allWindows[i].$eval('.paper-kicker', el => el.innerText).catch(() => `win-${i}`);
    console.log(`Window ${i}:`, kicker);
    await allWindows[i].scrollIntoViewIfNeeded();
    await page.waitForTimeout(300);
    const cleanName = kicker.replace(/[^a-zA-Z0-9_-]/g, '_').toLowerCase();
    await allWindows[i].screenshot({ path: `qa-shots/clean-window-${i}-${cleanName}.png` });
  }

  await browser.close();
})();
