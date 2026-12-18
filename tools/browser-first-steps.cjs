'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const { trial, start } = require('../resonance-core.cjs');
const { compile } = require('../workshop-core.cjs');

async function run(page) {
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url());
  });
  await page.addInitScript(() => localStorage.setItem('kinetica.language', 'zh-CN'));
  page.setDefaultTimeout(6500);
  const find = (s) => page.locator(s),
    click = (s) => find(s).first().click(),
    read = (s) => find(s).innerText();
  const ready = () => find('main[data-status=ready]').waitFor();
  const waitLab = () => find('.rn[data-status=ready]').waitFor();
  const press = (k) => page.keyboard.press(k);
  const scene = async () => {
    await ready();
    await click('[title="保存与导出"]');
    const [d] = await Promise.all([
      page.waitForEvent('download'),
      page.getByText('工程', { exact: true }).first().click(),
    ]);
    const s = JSON.parse(fs.readFileSync(await d.path(), 'utf8'));
    await click('[title="关闭"]:visible');
    return s;
  };
  await page.goto(pathToFileURL(resolve('index.html')).href);
  await waitLab();
  for (const rig of ['twins', 'butterfly']) {
    if (rig === 'butterfly') await click('.rn-select:first-child button:last-child');
    await waitLab();
    const take = trial(start(rig));
    const values = rig === 'twins' ? take.a.map((f) => f.e2 / f.total) : take.distance;
    await click('.rn-peak');
    assert.equal(+(await find('.rn-plot input').inputValue()), values.indexOf(Math.max(...values)));
    assert.match(await read('.rn-observe p'), rig === 'twins' ? /有弹簧.*无弹簧/ : /起初相距.*此刻相距/);
  }
  await click('.rn-moments [data-at="4"]');
  await click('.rn-challenges');
  await page.setViewportSize({ width: 360, height: 710 });
  await click('[data-challenge=catch]');
  const stage = find('.catch-stage');
  const freeze = () => click('[data-freeze]');
  await freeze();
  await page.waitForFunction(() => document.querySelector('[data-freeze]').innerText.includes('定格'));
  await freeze();
  assert.match(await read('#challenge-title'), /再靠近/);
  for (let i = 0; i < 3; i++) {
    await freeze();
    await page.waitForFunction(
      () => document.querySelector('.catch-stage').dataset.hit === 'true',
      null,
      { timeout: 12000 },
    );
    await press('Space');
    await find('[data-advance]').waitFor();
    assert.equal(await stage.getAttribute('data-hit'), 'true');
    assert.match(await read('.catch-status span'), new RegExp(i + 1 + ' / 3'));
    await click('[data-advance]');
  }
  assert.match(await read('.catch-status span'), /0 \/ 3/);
  await click('.ch-back');
  await click('[data-challenge=predict]');
  for (let i = 0; i < 4; i++) {
    await click('.ch-hint summary');
    assert.match(await read('.ch-hint p'), /最后两声/);
    const left = (await find('.ch-pose canvas').getAttribute('aria-label')).includes('左球向左');
    const fast = await find('.ch-track i')
      .last()
      .evaluate((el) => parseFloat(el.style.left) < 95);
    await click((left === fast) !== (i === 0) ? '.ch-left' : '.ch-controls button:last-child');
    if (!i) {
      const slider = find('.ch-replay input');
      await click('.ch-replay button');
      await page.waitForFunction(() => +document.querySelector('.ch-replay input').value < 2040);
      await slider.press('Home');
      assert.equal(await slider.inputValue(), '1800');
      assert.equal(await find('.ch-replay button').getAttribute('aria-pressed'), 'false');
      await slider.press('End');
      assert.equal(await slider.inputValue(), '2040');
    }
    if (i < 3) await click('.ch-controls .rn-primary');
  }
  assert.match(await read('.ch-result b'), /3 \/ 4/);
  await page.getByText('再练错题', { exact: true }).click();
  assert.match(await read('.ch-number span'), /1 \/ 1/);
  await click('.ch-back');
  await click('[data-challenge=listen]');
  await click('.abx-series');
  await find('.abx-deck button[aria-label="停止 A"]').waitFor();
  await click('.abx-series');
  assert.equal(await find('.abx-deck button[aria-pressed=true]').count(), 0);
  await click('.abx-series');
  for (const name of ['A', 'B', 'X'])
    await find('.abx-deck button[aria-label="停止 ' + name + '"]').waitFor();
  await find('.abx-choices button:first-child:enabled').waitFor();
  await click('.abx-choices button:first-child');
  await click('.abx-foot button');
  assert.equal(await find('.abx-series').getAttribute('aria-pressed'), 'false');
  assert.equal(await find('.abx-deck button i svg').count(), 0);
  await press('Escape');
  assert.equal(await read('.rn-clock strong'), '04.00');

  await click('[data-go=workshop]:visible');
  await ready();
  await click('[title="新建空白"]');
  for (const n of [5, 7, 11]) {
    await click('[data-flower="' + n + '"]');
    assert.equal(await read('.wk-petals p b'), '3 + ' + (n - 3) + ' = ' + n + ' 瓣');
    const flower = await scene();
    assert.equal(flower.pens.length, 1);
    const solve = compile(flower);
    const radii = Array.from({ length: 3840 }, (_, i) => {
      const { x, y } = solve(i / 240).C.tip;
      return Math.hypot(x, y);
    });
    assert.equal(
      radii.filter((r, i) => r > radii[(i + 3839) % 3840] && r >= radii[(i + 1) % 3840]).length,
      n,
    );
    await press('Control+z');
    await find('[data-flower="5"]').waitFor();
  }
  await page.setViewportSize({ width: 1280, height: 800 });
  await click('[data-flower="5"]');
  await click('[data-petals="11"]');
  assert.equal((await scene()).parts[2].turns, -8);
  await press('Control+z');
  assert.equal((await scene()).parts[2].turns, -2);
  await click('[title="新建空白"]');
  const box = await find('#drawing').boundingBox();
  const x = box.x + box.width / 2,
    y = box.y + box.height * 0.73;
  await page.mouse.click(x, y);
  await page.mouse.click(x + 90, y);
  await click('.wk-first-pen');
  const manual = await scene();
  assert.equal(manual.pens[0].on, manual.parts[1].id);
  await press('Control+z');
  assert.equal((await scene()).pens.length, 0);
  assert.deepEqual(errors, []);
  console.log(
    'Peak seeking, three timed catches, replay, retry, sequential listening, flower symmetry, pen attachment and undo passed.',
  );
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    await run(
      await browser.newPage({ viewport: { width: 1366, height: 800 }, reducedMotion: 'reduce' }),
    );
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
