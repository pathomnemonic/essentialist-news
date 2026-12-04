// node design/mockups/render.cjs   (needs Playwright; run from the repo root)
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1320, height: 960 }, deviceScaleFactor: 2 });
  await p.goto('file://' + path.resolve(__dirname, 'mockups2.html'));
  await p.waitForTimeout(500);
  const figs = await p.$$('figure');
  const names = ['4-two-bars','5-coach','6-settings'];
  for (let i = 0; i < figs.length; i++) {
    await figs[i].screenshot({ path: path.resolve(__dirname, names[i] + '.png') });
  }
  await p.screenshot({ path: path.resolve(__dirname, '_sheet2.png'), fullPage: true });
  await b.close();
})();
