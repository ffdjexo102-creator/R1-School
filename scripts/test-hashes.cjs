const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  
  // Test #product
  await page.goto('http://localhost:3000/#product', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'qa-shots/test-hash-product.png' });

  // Test #learn
  await page.goto('http://localhost:3000/#learn', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);
  await page.screenshot({ path: 'qa-shots/test-hash-learn.png' });

  await browser.close();
  console.log('Saved hash screenshots');
})();
