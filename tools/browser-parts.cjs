'use strict';
const assert = require('node:assert/strict');
const fs = require('node:fs');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const { replay } = require('../workshop-core.cjs');

const kinds = ['fixed', 'motor', 'gear', 'joint', 'rail', 'pendulum', 'spring', 'socket', 'pen'];
const errors = [];
async function open(browser, mobile = false) {
  const page = await browser.newPage({
    viewport: mobile ? { width: 320, height: 640 } : { width: 1366, height: 800 },
    reducedMotion: 'reduce',
    hasTouch: mobile,
    isMobile: mobile,
  });
  page.setDefaultTimeout(6500);
  page.on('pageerror', (err) => errors.push(err.message));
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url());
  });
  await page.addInitScript(() => localStorage.setItem('kinetica.language', 'zh-CN'));
  await page.goto(pathToFileURL(resolve('workshop.html')).href);
  await page.locator('main[data-status=ready]').waitFor();
  return page;
}
// Check before clicking. Playwright's automatic scrolling should not mask a
// guide that is below the fold or covered by another toolbar.
async function checkEntry(p, region, english = false) {
  const button = p.locator(region + ' .wk-parts-entry');
  assert.equal(await button.innerText(), english ? 'Parts guide' : '认识部件');
  assert.ok(
    await button.evaluate((el) => {
      const b = el.getBoundingClientRect();
      return (
        b.x >= 0 &&
        b.y >= 0 &&
        b.right <= innerWidth &&
        b.bottom <= innerHeight &&
        b.height >= 34 &&
        el.scrollWidth <= el.clientWidth + 1 &&
        el.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2))
      );
    }),
    'visible guide in ' + region,
  );
}
async function desktop(browser) {
  const p = await open(browser);
  const find = (s) => p.locator(s);
  const click = (s) => find(s).click();
  const select = (id) => click('[data-item=' + id + ']');
  const press = (k) => p.keyboard.press(k);
  const undo = () => press('Control+z');
  const retry = () => click('.wk-undo-delete button:first-of-type');
  const selected = () =>
    find('.wk-strip .chosen').evaluateAll((nodes) => nodes.map((n) => n.dataset.item));
  const download = async (label = '工程') => {
    await find('main[data-status=ready]').waitFor();
    await click('[title="保存与导出"]');
    const [file] = await Promise.all([
      p.waitForEvent('download'),
      find('.dialog').getByText(label, { exact: true }).click(),
    ]);
    const obj = JSON.parse(fs.readFileSync(await file.path(), 'utf8'));
    await click('.dialog [title="关闭"]');
    return obj;
  };
  await checkEntry(p, '.ks-doc');
  await click('.ks-doc .wk-parts-entry');
  await find('[data-motion=pendulum]').waitFor();
  await press('Escape');
  const initial = await download();
  const log = await download('操作记录');
  // Compare the center of the moving parts. Chrome can change edge
  // antialiasing after repeated readbacks even at an identical pose.
  const center = (el) => {
    const data = el.getContext('2d').getImageData(0, 0, el.width, el.height).data;
    let count = 0,
      x = 0,
      y = 0;
    for (let i = 0; i < data.length; i += 4) {
      const a = data[i + 3] / 255;
      count += a;
      x += a * ((i / 4) % el.width);
      y += a * Math.floor(i / (4 * el.width));
    }
    if (!count) throw Error('Empty demonstration');
    return [x / count, y / count, Math.sqrt(count)];
  };
  const image = () => find('.wk-demo canvas:last-of-type').evaluate(center);
  const distance = (pose, next) => Math.hypot(pose[0] - next[0], pose[1] - next[1]);
  await click('.wk-see');
  assert.equal(await find('[data-motion]').getAttribute('data-motion'), 'pendulum');
  assert.equal(await find('[data-guide-part]').count(), 9);
  for (const kind of kinds) {
    await click('[data-guide-part=' + kind + ']');
    await find('[data-motion=' + kind + ']').waitFor();
    assert.equal(await find('[data-demo-play]').getAttribute('aria-pressed'), 'false');
    const pose = await image();
    await click('.wk-demo-options button:last-child');
    assert.equal(await find('.wk-demo-options button:last-child').getAttribute('aria-pressed'), 'true');
    assert.ok(distance(pose, await image()) > 1, kind + ' comparison');
    await click('.wk-demo-options button:first-child');
    assert.ok(distance(pose, await image()) < 0.5, kind + ' resets');
  }
  const start = await image();
  await click('[data-demo-play]');
  let moved = false;
  for (let i = 0; i < 45 && !moved; i++) {
    await p.evaluate(() => new Promise(requestAnimationFrame));
    moved = distance(start, await image()) > 2;
  }
  assert.ok(moved, 'play moves the visible rig');
  await click('[data-demo-play]');
  await press('Escape');
  assert.deepEqual(await download('操作记录'), log);
  await click('.wk-see');
  await click('[data-guide-part=motor]');
  await click('[data-guide-use]');
  await click('[data-anchor=B]');
  await click('.ks-doc .wk-parts-entry');
  await find('[data-motion=motor]').waitFor();
  assert.equal(await find('[data-guide-use]').count(), 0);
  await press('Escape');
  await click('.wk-explain-tool');
  await click('[data-guide-part=pen]');
  assert.equal(await find('[data-guide-use]').count(), 0, 'protect pending placements');
  await press('Escape');
  assert.match(await find('#wk-hint').innerText(), /2\/2/);
  await press('Escape');
  assert.deepEqual(await download(), initial);
  console.log(
    'All nine live examples, comparisons, reduced motion, isolated history and unfinished placements passed.',
  );

  // In-place rewiring edits one attachment, preserving pen settings.
  await select('P1');
  await click('.wk-rewire');
  assert.deepEqual(await find('[data-attach]').evaluateAll((ns) => ns.map((n) => n.dataset.attach)), [
    'B',
    'C',
  ]);
  await click('[data-attach=B]');
  assert.deepEqual((await download()).pens, [{ ...initial.pens[0], on: 'B' }, initial.pens[1]]);
  assert.deepEqual(await selected(), ['P1']);
  await undo();
  await select('B');
  assert.equal(await find('.wk-rewire').count(), 0);
  await click('.wk-stage-delete');
  assert.equal(await find('.wk-keep').count(), 0, 'cannot skip a dynamic support');
  await press('Escape');
  await select('C');
  await click('.wk-stage-delete');
  assert.match(await find('.wk-chosen-list').innerText(), /重力摆 C/);
  assert.deepEqual(await find('.wk-linked-list [data-removed]').allTextContents(), [
    '电机 D',
    '画笔 P1',
    '画笔 P2',
  ]);
  assert.equal(await find('.wk-danger b').textContent(), '4');
  await click('.wk-remove-actions button:first-child');
  assert.deepEqual(await download(), initial);
  await click('.wk-part-title [title="删除部件"]');
  await click('.wk-keep input');
  assert.equal(await find('.wk-danger b').textContent(), '1');
  await click('.wk-danger');
  assert.deepEqual(await selected(), ['B']);
  const kept = await download();
  assert.deepEqual(kept.parts, [...initial.parts.slice(0, 2), { ...initial.parts[3], at: 'B' }]);
  assert.deepEqual(kept.pens, [initial.pens[0], { ...initial.pens[1], on: 'B' }]);
  assert.deepEqual(replay(await download('操作记录')), kept);
  await retry();
  assert.deepEqual(await selected(), ['C']);
  assert.deepEqual(await download(), initial);
  await press('Control+y');
  assert.deepEqual(await download(), kept);
  await undo();
  await press('Delete');
  await click('.wk-danger');
  const cascade = await download();
  assert.deepEqual(cascade.parts, initial.parts.slice(0, 2));
  assert.equal(cascade.pens.length, 0);
  await retry();
  assert.deepEqual(await download(), initial);
  await select('P1');
  await click('.wk-part-title [title="复制部件"]');
  assert.equal((await download()).pens.length, 3);
  await click('.wk-stage-delete');
  assert.equal(await find('.wk-removal').count(), 0);
  assert.deepEqual(await download(), initial);
  await retry();
  assert.equal((await download()).pens.length, 3);
  await undo();
  await select('P1');
  await click('.wk-multi');
  await select('P2');
  assert.equal(await find('.params').count(), 0);
  assert.deepEqual(await selected(), ['P1', 'P2']);
  await click('.wk-group-actions button:last-child:not(.link)');
  assert.equal(await find('.wk-keep').count(), 0);
  assert.equal(await find('.wk-danger b').textContent(), '2');
  await click('.wk-danger');
  assert.equal((await download()).pens.length, 0);
  await retry();
  assert.deepEqual(await selected(), ['P1', 'P2']);
  await click('.wk-group-head button');
  assert.equal((await selected()).length, 6);
  await press('Backspace');
  await click('.wk-danger');
  await find('[data-start=arm]').waitFor();
  await retry();
  assert.deepEqual(await download(), initial);
  await press('Escape');
  await select('P1');
  await click('.modes button:nth-child(3)');
  await press('Delete');
  assert.deepEqual(await download(), initial, 'no hidden deletion in the print view');
  await click('[title="新建空白"]');
  await checkEntry(p, '.wk-entry');
  await click('.wk-entry .wk-parts-entry');
  await find('[data-motion=motor]').waitFor();
  await click('[data-guide-use]');
  assert.equal(await find('.ghost').count(), 0);
  assert.equal((await download()).parts.length, 0, 'choosing a tool should not add a part');
  await p.close();
  console.log(
    'Reattach, duplicate, cancel, deletion with and without dependents, multiselect, undo, redo and exported history passed.',
  );
}
async function mobile(browser) {
  const p = await open(browser, true);
  const find = (s) => p.locator(s);
  const tap = (s) => find(s).tap();
  const fits = async () => {
    const clipped = await p.evaluate(() =>
      Array.from(
        document.querySelectorAll(
          'main,.wk-dialog[open],.wk-part-title,.wk-demo-options,.wk-group-actions,.wk-wiring,.hint,.wk-strip,.wk-undo-delete',
        ),
      )
        .filter((n) => n.clientWidth && n.scrollWidth > n.clientWidth + 1)
        .map((n) => n.className),
    );
    assert.deepEqual(clipped, []);
  };
  for (const english of [false, true]) {
    if (english) await tap('.ks-language:visible');
    await checkEntry(p, '.ks-doc', english);
    await tap('.ks-doc .wk-parts-entry');
    await find('.wk-manual[open]').waitFor();
    await tap('.wk-dialog h2 button');
    await tap('.wk-edit');
    await tap('.wk-see');
    for (const kind of kinds) {
      await tap('[data-guide-part=' + kind + ']');
      const guide = find('.wk-manual');
      await fits();
      assert.ok(
        await guide.evaluate((n) => n.scrollHeight <= n.clientHeight + 1),
        'demo fits at 320: ' + kind,
      );
      if (english) assert.doesNotMatch(await guide.innerText(), /[\u3400-\u9fff]/);
    }
    await tap('.wk-dialog h2 button');
    await tap('.wk-rewire');
    await find('[data-attach=A]').waitFor();
    await fits();
    await tap('.wk-rewire');
    await tap('.wk-multi');
    await tap('[data-item=D]');
    assert.equal(await find('.selectionBar').isVisible(), false);
    assert.equal(await find('.wk-strip .chosen').count(), 2);
    await fits();
    await tap('.wk-multi');
    await tap('.wk-editbar button:first-child');
    await tap('.wk-stage-delete');
    await fits();
    if (english) assert.doesNotMatch(await find('.wk-removal').innerText(), /[\u3400-\u9fff]/);
    await tap('.wk-danger');
    await find('.wk-undo-delete').waitFor();
    await fits();
    assert.ok(
      await find('[data-quick=pen]').evaluate((n) => {
        const b = n.getBoundingClientRect();
        return n.contains(document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2));
      }),
      'recovery should leave the next tool usable',
    );
    await tap('.wk-undo-delete button:first-of-type');
    await find('[data-item=C].chosen').waitFor();
  }
  await tap('.ks-local button:first-child');
  await checkEntry(p, '.wk-entry', true);
  await tap('.wk-entry .wk-parts-entry');
  await tap('[data-guide-part=spring]');
  await tap('[data-guide-use]');
  await find('[data-tool=spring].chosen').waitFor();
  assert.equal(await find('.ghost').count(), 0);
  await p.close();
  console.log(
    'Chinese and English mobile guide, touch controls, group actions and unobstructed recovery passed.',
  );
}
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    await desktop(browser);
    await mobile(browser);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
