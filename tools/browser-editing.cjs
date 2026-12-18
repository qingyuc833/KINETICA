'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const { replay } = require('../workshop-core.cjs');

async function run(browser) {
  const errors = [];
  const open = async (touch = false) => {
    const page = await browser.newPage({
      viewport: touch ? { width: 320, height: 640 } : { width: 1366, height: 800 },
      hasTouch: touch,
      isMobile: touch,
      reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(6500);
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => {
      if (/^https?:/.test(r.url())) errors.push(r.url());
    });
    await page.addInitScript(() => localStorage.setItem('kinetica.language', 'zh-CN'));
    await page.goto(pathToFileURL(resolve('workshop.html')).href);
    await page.locator('main[data-status=ready]').waitFor();
    return page;
  };
  const p = await open();
  const find = (s) => p.locator(s);
  const click = (s) => find(s).click();
  const ready = () => find('main[data-status=ready]').waitFor();
  const press = (k) => p.keyboard.press(k);
  const create = () => click('[title="新建空白"]');
  const tool = (k) => click('[data-tool=' + k + ']');
  const undo = () => press('Control+z');
  const redo = () => press('Control+y');
  async function download(label = '工程') {
    await ready();
    await click('[title="保存与导出"]');
    const [file] = await Promise.all([
      p.waitForEvent('download'),
      p.locator('.dialog').getByText(label, { exact: true }).click(),
    ]);
    const parsed = JSON.parse(fs.readFileSync(await file.path(), 'utf8'));
    await click('.dialog [title="关闭"]');
    return parsed;
  }

  await create();
  await click('[data-start=draw]');
  const b = await find('#drawing').boundingBox();
  const x = b.x + b.width / 2,
    y = b.y + b.height / 2;
  await p.mouse.click(x, y);
  assert.match(await find('#wk-hint').innerText(), /2\/2/);
  assert.equal((await download()).parts.length, 0, 'a pending anchor cannot leak into export');
  await press('Escape');
  assert.equal((await download()).parts.length, 0);
  await tool('spring');
  await p.mouse.move(x, y);
  await p.mouse.down();
  await p.mouse.move(x + 77, y + 25);
  await press('Escape');
  await p.mouse.up();
  assert.equal((await download()).parts.length, 0, 'cancel while dragging');
  for (const kind of ['motor', 'pendulum', 'spring']) {
    await tool(kind);
    await p.mouse.move(x, y);
    await p.mouse.down();
    await p.mouse.move(x + 135, y + 76, { steps: 6 });
    assert.equal(await find('.wk-build li[aria-current=step]').count(), 1);
    await p.mouse.up();
    const result = await download();
    assert.deepEqual(
      result.parts.map((v) => v.kind),
      ['fixed', kind],
    );
    assert.equal(result.parts[1].at, result.parts[0].id);
    assert.deepEqual(replay(await download('操作记录')), result);
    await undo();
    assert.equal((await download()).parts.length, 0);
    await redo();
    assert.deepEqual(await download(), result);
    await undo();
  }
  // Undoing a new child of an existing pivot must preserve the parent.
  await tool('fixed');
  await p.mouse.click(x, y);
  await tool('motor');
  await click('[data-anchor=N1]');
  await click('.wk-back');
  await click('[data-anchor=N1]');
  await click('[data-default=motor]');
  await undo();
  assert.deepEqual(
    (await download()).parts.map((n) => n.kind),
    ['fixed'],
  );
  await redo();
  await tool('pen');
  await find('[data-mount=N2]').first().click();
  assert.equal((await download()).pens[0].along, 0.5);
  await click('[data-along="1"]');
  await click('.wk-parent button');
  assert.equal(await find('[data-item=N2]').getAttribute('aria-pressed'), 'true');
  const original = await download();
  await click('[data-extend=motor]');
  const extended = await download();
  assert.equal(extended.parts.length, 3);
  assert.equal(extended.pens[0].on, extended.parts[2].id);
  assert.deepEqual(extended.pens[0], { ...original.pens[0], on: extended.parts[2].id });
  await undo();
  assert.deepEqual(await download(), original);
  await click('[data-item=N2]');
  await click('.wk-direction button:last-child');
  await click('[title="多转一圈"]');
  assert.equal((await download()).parts[1].turns, -4);
  const number = find('input[type=number][aria-label="旋臂长度"]');
  await number.fill('500');
  assert.equal(await number.getAttribute('aria-invalid'), 'true');
  await number.press('Enter');
  const before = await download();
  assert.equal(before.parts[1].r, original.parts[1].r);

  const scrub = async () => {
    const slider = find('input[type=range][aria-label^="旋臂长度"]');
    const box = await slider.boundingBox();
    const move = (f) => p.mouse.move(box.x + box.width * f, box.y + box.height / 2, { steps: 4 });
    await move(0.25);
    await p.mouse.down();
    await move(0.48);
    await find('main[data-preview=outline]').waitFor();
    assert.notEqual(+(await number.inputValue()), before.parts[1].r);
    return move;
  };
  const keepMoving = await scrub();
  await press('Escape');
  await keepMoving(0.72);
  await p.mouse.up();
  assert.deepEqual(await download(), before);
  const { actions } = await download('操作记录');
  await scrub();
  await p.mouse.up();
  assert.notEqual((await download()).parts[1].r, before.parts[1].r);
  assert.equal((await download('操作记录')).actions.length, actions.length + 1);
  await undo();
  assert.deepEqual(await download(), before);
  await create();
  await tool('pen');
  await click('button.wk-task');
  await find('[data-mount=N2]').last().click();
  assert.equal((await download()).pens[0].on, 'N2');
  await p.reload();
  await find('.workname span[title="未命名作品"]').waitFor();
  assert.equal((await download()).pens[0].along, 1);
  console.log(
    'Construction, cancellation, grouped undo, existing pivots, mounting, pen transfer, slider preview, history and restore passed.',
  );

  const mobile = await open(true);
  const tap = (s) => mobile.locator(s).tap();
  const fits = async () => {
    const overflow = await mobile.evaluate(() =>
      Array.from(
        document.querySelectorAll(
          'main,.stage,.scroll,.wk-extend,.wk-direction,.hint,.field,.wk-build,.wk-strip',
        ),
      )
        .filter((n) => n.clientWidth && n.scrollWidth > n.clientWidth + 1)
        .map((n) => n.className),
    );
    assert.deepEqual(overflow, []);
  };
  await tap('[title="新建空白"]');
  await tap('[data-start=arm]');
  await tap('[data-quick=motor]');
  await tap('[data-quick=pen]');
  await tap('.wk-edit');
  await mobile.locator('.wk-compact').waitFor();
  await tap('[data-along="0.5"]');
  await fits();
  await tap('.wk-parent button');
  await tap('[title="少转一圈"]');
  assert.equal(await mobile.locator('input[aria-label="每16秒"]').inputValue(), '4');
  const canvas = await mobile.locator('#drawing').boundingBox();
  assert.ok(canvas.y >= 0 && canvas.height >= 120 && canvas.y + canvas.height < 640);
  await tap('.wk-editbar button:first-child');
  await tap('[title="新建空白"]');
  await tap('[data-start=draw]');
  const box = await mobile.locator('#drawing').boundingBox();
  await mobile.touchscreen.tap(box.x + 100, box.y + 70);
  await mobile.touchscreen.tap(box.x + 196, box.y + 110);
  await tap('[data-quick=pen]');
  await mobile.locator('main[data-status=ready]').waitFor();
  await tap('.ks-language:visible');
  for (const kind of [
    'motor',
    'fixed',
    'rail',
    'joint',
    'pendulum',
    'spring',
    'gear',
    'socket',
    'pen',
  ]) {
    await tap('[data-tool=' + kind + ']');
    await fits();
    assert.doesNotMatch(await mobile.locator('.wk-build').innerText(), /[\u3400-\u9fff]/);
    assert.doesNotMatch(await mobile.locator('#wk-hint').innerText(), /[\u3400-\u9fff]/);
  }
  assert.deepEqual(errors, []);
  console.log('Mobile tap construction, compact editing, bilingual steps and narrow layouts passed.');
}

(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    await run(browser);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
