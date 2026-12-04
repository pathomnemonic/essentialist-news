// node design/mockups/render.cjs   (needs Playwright; run from the repo root)
const { chromium } = require('playwright');
const path = require('path');
(async () => {
  const b = await chromium.launch();
  const p = await b.newPage({ viewport: { width: 1320, height: 960 }, deviceScaleFactor: 2 });
  await p.goto('file://' + path.resolve(__dirname, 'mockups.html'));
  await p.waitForTimeout(500);
  const figs = await p.$$('figure');
  const names = ['1-score-field', '1b-quiet-day', '3-arc-story'];
  for (let i = 0; i < figs.length; i++) {
    await figs[i].screenshot({ path: path.resolve(__dirname, names[i] + '.png') });
  }
  await p.screenshot({ path: path.resolve(__dirname, '_sheet.png'), fullPage: true });
  await b.close();
})();
