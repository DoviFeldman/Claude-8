// End-to-end smoke test for PageCraft: drives the builder, checks editing
// interactions, exports the ZIP, and validates the exported site.
const { chromium } = require('playwright-core');
const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const BASE = 'http://localhost:8080';
const OUT = path.join(__dirname, 'out');

let failures = 0;
function check(name, cond, extra = '') {
  console.log(`${cond ? 'PASS' : 'FAIL'}  ${name}${cond ? '' : '  ' + extra}`);
  if (!cond) failures++;
}

(async () => {
  fs.rmSync(OUT, { recursive: true, force: true });
  fs.mkdirSync(OUT, { recursive: true });

  const browser = await chromium.launch({ executablePath: process.env.PW_CHROMIUM || '/opt/pw-browsers/chromium' });
  const page = await browser.newPage({ viewport: { width: 1600, height: 1000 } });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  // Resource-load failures (Google Fonts is blocked in this sandbox) aren't JS errors.
  page.on('console', m => {
    if (m.type() === 'error' && !/Failed to load resource/.test(m.text())) errors.push(m.text());
  });

  await page.goto(BASE, { waitUntil: 'networkidle' });
  await page.waitForSelector('#canvas .pc-el');
  const settle = () => page.waitForTimeout(150);

  // 1. Starter template loaded
  let project = await page.evaluate(() => window.__pc.getProject());
  check('starter template has 3 pages', project.pages.length === 3);
  check('home page has elements', project.pages[0].elements.length > 10);

  // 2. Click-to-add a rectangle
  const before = project.pages[0].elements.length;
  await page.click('.element-tile:has-text("Rectangle")');
  project = await page.evaluate(() => window.__pc.getProject());
  check('click-to-add adds element', project.pages[0].elements.length === before + 1);
  let sel = await page.evaluate(() => window.__pc.getSelection());
  check('new element is selected', sel.length === 1);
  const newId = sel[0];

  // 3. Drag the new rectangle
  const getEl = async id => page.evaluate(i => {
    const p = window.__pc.getProject();
    for (const pg of p.pages) { const e = pg.elements.find(x => x.id === i); if (e) return e; }
  }, id);
  let el = await getEl(newId);
  const startPos = { x: el.x, y: el.y };
  const node = page.locator(`#canvas [data-id="${newId}"]`);
  let box = await node.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 120, box.y + box.height / 2 + 80, { steps: 8 });
  await page.mouse.up(); await settle();
  el = await getEl(newId);
  check('drag moved the element', el.x !== startPos.x && el.y !== startPos.y,
    JSON.stringify({ before: startPos, after: { x: el.x, y: el.y } }));

  // 4. Resize via SE handle
  const wBefore = el.w;
  const handle = page.locator('.handle-se');
  box = await handle.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 90, box.y + 60, { steps: 6 });
  await page.mouse.up(); await settle();
  el = await getEl(newId);
  check('resize changed width', el.w > wBefore, `w ${wBefore} -> ${el.w}`);

  // 5. Rotate
  const rotHandle = page.locator('.rotate-handle');
  box = await rotHandle.boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + 150, box.y + 150, { steps: 6 });
  await page.mouse.up(); await settle();
  el = await getEl(newId);
  check('rotate changed rotation', el.rotation !== 0, `rotation=${el.rotation}`);

  // 6. Inspector: change X input, then undo
  const xInput = page.locator('.insp-row', { hasText: 'X' }).first().locator('input');
  await xInput.fill('50');
  await xInput.dispatchEvent('change');
  el = await getEl(newId);
  check('inspector X input applies', el.x === 50, `x=${el.x}`);
  await page.keyboard.press('Escape');
  await page.click('#workspace', { position: { x: 30, y: 30 } });
  await page.keyboard.press('Control+z');
  el = await getEl(newId);
  check('undo reverts X change', el.x !== 50, `x=${el.x}`);

  // 7. Keyboard: select, nudge, duplicate, delete
  await node.click();
  el = await getEl(newId);
  const xb = el.x;
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('ArrowRight');
  el = await getEl(newId);
  check('arrow keys nudge', el.x === xb + 2, `x ${xb} -> ${el.x}`);
  const countBeforeDup = (await page.evaluate(() => window.__pc.getProject())).pages[0].elements.length;
  await page.keyboard.press('Control+d');
  let count = (await page.evaluate(() => window.__pc.getProject())).pages[0].elements.length;
  check('Ctrl+D duplicates', count === countBeforeDup + 1);
  await page.keyboard.press('Delete');
  count = (await page.evaluate(() => window.__pc.getProject())).pages[0].elements.length;
  check('Delete removes', count === countBeforeDup);

  // 8. Double-click text editing
  const headingId = project.pages[0].elements.find(e => e.type === 'heading').id;
  await page.dblclick(`#canvas [data-id="${headingId}"]`);
  await page.keyboard.press('Control+a');
  await page.keyboard.type('My Test Site');
  await page.click('#workspace', { position: { x: 30, y: 300 } });
  const heading = await getEl(headingId);
  check('inline text edit commits', heading.text.content === 'My Test Site', heading.text.content);

  // 9. Pages: switch via toolbar
  const aboutId = project.pages[1].id;
  await page.selectOption('#page-switcher', aboutId);
  const active = await page.evaluate(() => document.querySelector('#canvas').style.height);
  check('page switch renders about page', active === project.pages[1].height + 'px', active);
  await page.selectOption('#page-switcher', project.pages[0].id);

  // 10. Image upload via the Images tab
  // tiny 4x4 red png fixture
  const pngB64 = 'iVBORw0KGgoAAAANSUhEUgAAAAQAAAAECAIAAAAmkwkpAAAAFElEQVR4nGP8z4APMOGVHb7SAJcbAR3cn3aPAAAAAElFTkSuQmCC';
  fs.writeFileSync(path.join(OUT, 'fixture.png'), Buffer.from(pngB64, 'base64'));
  await page.click('#sidebar-tabs button[data-tab="images"]');
  const [chooser] = await Promise.all([
    page.waitForEvent('filechooser'),
    page.click('.upload-btn'),
  ]);
  await chooser.setFiles(path.join(OUT, 'fixture.png'));
  await page.waitForFunction(() => Object.keys(window.__pc.getProject().assets).length > 0);
  project = await page.evaluate(() => window.__pc.getProject());
  check('image uploaded to assets', Object.keys(project.assets).length === 1);
  check('image element added', project.pages[0].elements.some(e => e.type === 'image' && e.assetId));

  // 11. Autosave + reload
  await page.waitForTimeout(1200);
  await page.reload({ waitUntil: 'networkidle' });
  await page.waitForSelector('#canvas .pc-el');
  project = await page.evaluate(() => window.__pc.getProject());
  check('autosave restored after reload',
    project.pages[0].elements.some(e => e.type === 'heading' && e.text.content === 'My Test Site') &&
    Object.keys(project.assets).length === 1);

  // 12. Preview opens and renders
  await page.click('#btn-preview');
  await page.waitForSelector('.preview-modal iframe');
  await page.waitForTimeout(600);
  const previewOk = await page.evaluate(() => {
    const f = document.querySelector('.preview-modal iframe');
    return !!f.contentDocument?.querySelector('.pc-page');
  });
  check('preview renders the page', previewOk);
  await page.click('.preview-close');

  // 13. Export ZIP
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.click('#btn-export'),
  ]);
  const zipPath = path.join(OUT, 'site.zip');
  await download.saveAs(zipPath);
  check('export downloads a zip', fs.existsSync(zipPath) && fs.statSync(zipPath).size > 1000);

  const siteDir = path.join(OUT, 'site');
  execSync(`unzip -o -q ${zipPath} -d ${siteDir}`);
  const files = fs.readdirSync(siteDir);
  check('zip manifest', ['index.html', 'about.html', 'contact.html', 'style.css', 'script.js', 'assets']
    .every(f => files.includes(f)), files.join(','));
  const imgFiles = fs.readdirSync(path.join(siteDir, 'assets'));
  check('assets exported as files', imgFiles.length === 1, imgFiles.join(','));
  const imgBytes = fs.readFileSync(path.join(siteDir, 'assets', imgFiles[0]));
  check('image is real binary PNG', imgBytes.slice(1, 4).toString() === 'PNG');

  // 14. Serve the exported site and validate in a fresh page
  const { spawn } = require('child_process');
  const server2 = spawn('python3', ['-m', 'http.server', '8081'], { cwd: siteDir });
  await new Promise(r => setTimeout(r, 800));
  try {
    const site = await browser.newPage({ viewport: { width: 1400, height: 900 } });
    const siteErrors = [];
    site.on('pageerror', e => siteErrors.push(String(e)));
    await site.goto('http://localhost:8081/index.html', { waitUntil: 'networkidle' });
    const pcPage = site.locator('.pc-page');
    check('exported index renders .pc-page', await pcPage.count() === 1);

    // Positions match the model
    const model = project.pages[0].elements.find(e => e.type === 'heading' && e.text.content === 'My Test Site');
    const rect = await site.evaluate(id => {
      const el = document.getElementById(id);
      const pg = document.querySelector('.pc-page').getBoundingClientRect();
      const r = el.getBoundingClientRect();
      return { x: r.left - pg.left, y: r.top - pg.top, font: getComputedStyle(el).fontFamily };
    }, model.id);
    check('exported element position matches model',
      Math.abs(rect.x - model.x) < 1 && Math.abs(rect.y - model.y) < 1,
      JSON.stringify({ model: { x: model.x, y: model.y }, rect }));
    check('exported font applied', rect.font.includes(model.text.fontFamily), rect.font);

    // Page link navigation
    const aboutLink = site.locator('a[href="about.html"]').first();
    check('page link exists in export', await aboutLink.count() >= 1);
    await aboutLink.click();
    await site.waitForURL('**/about.html');
    check('clicking button navigates to about.html', site.url().endsWith('about.html'));

    // Mobile scaling
    await site.setViewportSize({ width: 390, height: 800 });
    await site.waitForTimeout(300);
    const scale = await site.evaluate(() => {
      const t = document.querySelector('.pc-page').style.transform;
      const m = t.match(/scale\(([\d.]+)\)/);
      return m ? parseFloat(m[1]) : 1;
    });
    check('mobile viewport scales page', Math.abs(scale - 390 / 1200) < 0.01, `scale=${scale}`);
    const hasHScroll = await site.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
    check('no horizontal scroll on phone', !hasHScroll);
    check('no JS errors on exported site', siteErrors.length === 0, siteErrors.join(' | '));
  } finally {
    server2.kill();
  }

  check('no JS errors in builder', errors.length === 0, errors.slice(0, 5).join(' | '));

  await browser.close();
  console.log(failures === 0 ? '\nALL CHECKS PASSED' : `\n${failures} CHECK(S) FAILED`);
  process.exit(failures ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
