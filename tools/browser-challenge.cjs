'use strict';
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { pathToFileURL } = require('node:url');
const { resolve } = require('node:path');

async function run() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage({
      reducedMotion: 'reduce',
      viewport: { width: 1280, height: 720 },
    });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => {
      if (/^https?:/.test(r.url())) errors.push(r.url());
    });
    page.setDefaultTimeout(5500);
    const find = (s) => page.locator(s);
    const click = (s) => find(s).click();
    const press = (k) => page.keyboard.press(k);
    await page.goto(pathToFileURL(resolve('index.html')).href);
    await find('.rn[data-status=ready]').waitFor();
    assert.equal(await find('.ks-tabs button:visible').count(), 2);
    assert.equal(await find('.rn-knob input:visible').count(), 1);
    for (const summary of await find('.rn-settings summary').all()) {
      await summary.click();
      assert.ok((await find('.rn-knob input:visible').count()) > 1);
      await summary.click();
    }
    await click('.rn-moments [data-at="4"]');
    await click('.rn-challenges');
    await click('[data-challenge=listen]');
    await click('.rn-blind .ch-back');
    await click('[data-challenge=predict]');
    const pairs = new Set();
    for (const [i, width] of [320, 390, 800, 1366].entries()) {
      await page.setViewportSize({ width, height: 740 });
      const pose = find('.ch-pose canvas');
      assert.ok((await pose.boundingBox()).height > 100);
      assert.equal(await find('.ch-track i').count(), 9);
      assert.doesNotMatch(await find('dialog[open]').innerText(), /\p{Script=Han}/u);
      assert.ok(await find('dialog[open]').evaluate((d) => d.scrollWidth <= d.clientWidth));
      const leftStart = (await pose.getAttribute('aria-label')).includes('left bob is pulled');
      const earlier = await find('.ch-track i')
        .last()
        .evaluate((t) => parseFloat(t.style.left) < 95);
      pairs.add(String(leftStart) + earlier);
      await click('.ch-sound button');
      await page.waitForFunction(
        () => parseFloat(document.querySelector('.ch-track').style.getPropertyValue('--heard')) > 1,
      );
      await press('f');
      assert.equal(await find('.rn-full').count(), 0);
      if (i === 0) {
        await click('.ch-sound button');
        assert.equal(await find('.ch-sound button').getAttribute('aria-pressed'), 'false');
        await click('.ch-sound button');
      }
      // Solve from the visible cues alone. The early rhythm crosses once more by 8.5 s.
      await click(leftStart === earlier ? '.ch-left' : '.ch-controls button:last-child');
      assert.match(await find('.ch-result b').innerText(), new RegExp(i + 1 + ' / ' + (i + 1)));
      assert.match(await find('.ch-quiz p').innerText(), earlier ? /8\.325/ : /8\.608/);
      await click('.ch-controls .rn-primary');
    }
    assert.equal(pairs.size, 4);
    assert.equal(await find('dialog[open]').count(), 0);
    assert.equal(await find('.rn-clock strong').innerText(), '04.00');
    await click('.ks-language:visible');
    await click('.rn-challenges');
    await click('[data-challenge=predict]');
    await click('.ch-sound button');
    await press('Escape');
    await find('.ch-dialog').waitFor({ state: 'detached' });
    assert.equal(await find('.rn-clock strong').innerText(), '04.00');
    await click('[data-go=workshop]:visible');
    await find('main[data-status=ready]').waitFor();
    const toggle = find('.view-toggle');
    await toggle.press('ArrowDown');
    await click('.view-options [data-option=in]');
    assert.notEqual(await find('.view-scale .pct').innerText(), '100%');
    await click('.view-scale .pct');
    assert.equal(await find('.view-scale .pct').innerText(), '100%');
    for (const key of ['snap', 'grid']) {
      const button = find('.view-options [data-option=' + key + ']');
      const before = await button.getAttribute('aria-pressed');
      await button.click();
      assert.notEqual(await button.getAttribute('aria-pressed'), before);
      await button.click();
    }
    await press('Escape');
    assert.ok(await toggle.evaluate((n) => document.activeElement === n));
    await page.setViewportSize({ width: 320, height: 640 });
    const targets = await find('.stage nav button').evaluateAll((items) =>
      items.map((b) => [b.clientWidth, b.clientHeight]),
    );
    assert.equal(targets.length, 10);
    assert.ok(targets.every(([w, h]) => w >= 44 && h >= 44));
    assert.ok(await find('footer').evaluate((e) => e.getBoundingClientRect().bottom <= innerHeight + 1));
    await click('.view-focus');
    assert.ok(await find('main.focus .stage').evaluate((e) => e.clientHeight > innerHeight * 0.85));
    await click('.view-focus');
    await toggle.click();
    const box = await find('.view-options').boundingBox();
    assert.ok(box.x >= 0 && box.x + box.width <= 320);
    await click('.view-options [title="适应画布 F"]');
    await click('nav [data-tool=fixed]');
    await toggle.click();
    const parts = await find('.ks-undo button').first().isDisabled();
    await find('#drawing').click({ position: { x: 105, y: 200 } });
    assert.equal(await find('.view-options').count(), 0);
    assert.equal(await find('.ks-undo button').first().isDisabled(), parts);
    await press('Escape');
    await click('[data-go=resonance]:visible');
    await find('.rn[data-status=ready]').waitFor();
    assert.equal(await find('.rn-clock strong').innerText(), '04.00');
    assert.deepEqual(errors, []);
    console.log(
      'Four predictions, controls, audio, keyboard, mobile view menu and workspace progress passed.',
    );
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
