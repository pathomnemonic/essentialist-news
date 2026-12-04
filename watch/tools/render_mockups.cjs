// Render watch/mockups/mockups.html to one PNG per screen plus a contact sheet.
//
//   node watch/tools/render_mockups.cjs
//
// Needs Playwright with Chromium. Serves watch/ over a throwaway local server
// so the page can fetch the fixtures. The PNGs illustrate the spec; they are
// not pixel specifications.
const http = require("http");
const fs = require("fs");
const path = require("path");
const { chromium } = require("playwright");

const WATCH = path.resolve(__dirname, "..");
const PNG = path.join(WATCH, "mockups", "png");
const TYPES = { ".html": "text/html", ".json": "application/json", ".js": "text/javascript" };

const server = http.createServer((req, res) => {
  const file = path.join(WATCH, decodeURIComponent(req.url.split("?")[0]));
  if (!file.startsWith(WATCH) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); return res.end();
  }
  res.writeHead(200, { "Content-Type": TYPES[path.extname(file)] || "application/octet-stream" });
  fs.createReadStream(file).pipe(res);
});

(async () => {
  fs.mkdirSync(PNG, { recursive: true });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  const url = `http://127.0.0.1:${server.address().port}/mockups/mockups.html`;
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, deviceScaleFactor: 2 });
  const errors = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(String(e)));
  await page.goto(url);
  await page.waitForSelector("body[data-ready='1']");
  const ids = await page.$$eval("[data-id]", (els) => els.map((e) => e.dataset.id));
  for (const id of ids) await page.locator(`[data-id='${id}']`).screenshot({ path: path.join(PNG, `${id}.png`) });
  await page.screenshot({ path: path.join(PNG, "_sheet.png"), fullPage: true });
  await browser.close();
  server.close();
  console.log(`rendered ${ids.length} screens to ${PNG}`);
  if (errors.length) { console.log("errors:", errors); process.exit(1); }
})();
