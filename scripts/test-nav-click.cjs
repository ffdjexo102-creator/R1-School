const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  await page.goto('http://localhost:3000', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1000);

  // Click on Lessons in the nav
  await page.click('a[href="#learn"]');
  await page.waitForTimeout(2000);
  await page.screenshot({ path: 'qa-shots/clean-learn-screen.png' });

  // Click on Progress in the nav
  await page.click('a[href="#progress"]');
  await page.waitForTimeout(2000);
  await page.screenshot({ path: 'qa-shots/clean-progress-screen.png' });

  // Click on Platform in the nav
  await page.click('a[href="#product"]');
  await page.waitForTimeout(2000);
  await page.screenshot({ path: 'qa-shots/clean-product-screen.png' });

  await browser.close();
  console.log('Done capturing nav sections');
})();
