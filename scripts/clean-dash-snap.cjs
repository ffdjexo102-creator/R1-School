const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto('http://localhost:3000', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);

  // Hide any overlapping logo or svg if present
  await page.evaluate(() => {
    const svgs = document.querySelectorAll('svg');
    for (const s of svgs) {
      const rect = s.getBoundingClientRect();
      if (rect.width > 300) {
        s.style.display = 'none';
      }
    }
    const canvas = document.querySelectorAll('canvas');
    for (const c of canvas) c.style.display = 'none';
  });

  const win = await page.$('.ink-reactive');
  if (win) {
    await win.screenshot({ path: 'qa-shots/clean-dashboard-preview-exact.png' });
    console.log('Saved clean-dashboard-preview-exact.png');
  }

  await browser.close();
})();
