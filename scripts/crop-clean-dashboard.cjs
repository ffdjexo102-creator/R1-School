const { chromium } = require('playwright');

(async () => {
  const browser = await chromium.launch({ headless: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  
  await page.goto('http://localhost:3000/#product', { waitUntil: 'networkidle' });
  await page.waitForTimeout(1500);

  // In #product, find the window element (the preview of the dashboard)
  const windowEl = await page.$('section[data-section="product"] .ink-reactive');
  if (windowEl) {
    await windowEl.screenshot({ path: 'qa-shots/dashboard-clean-card.png' });
    console.log('Saved qa-shots/dashboard-clean-card.png');
  } else {
    // If not found with section[data-section="product"], find any .ink-reactive visible
    const wins = await page.$$('.ink-reactive');
    for (let i = 0; i < wins.length; i++) {
      const isVis = await wins[i].isVisible();
      if (isVis) {
        await wins[i].screenshot({ path: `qa-shots/dashboard-clean-vis-${i}.png` });
        console.log(`Saved qa-shots/dashboard-clean-vis-${i}.png`);
      }
    }
  }

  // Also let's take a clean shot of the full section with nice margin
  const productSection = await page.$('section[data-section="product"]');
  if (productSection) {
    await productSection.screenshot({ path: 'qa-shots/dashboard-clean-section.png' });
    console.log('Saved qa-shots/dashboard-clean-section.png');
  }

  await browser.close();
})();
