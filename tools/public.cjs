'use strict';
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { version } = require('../package.json');
const url = 'https://kinetica.test/KINETICA/';

async function check(policy) {
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: ['--autoplay-policy=' + policy],
  });
  try {
    const page = await browser.newPage({ locale: 'zh-CN', viewport: { width: 1366, height: 810 } });
    page.setDefaultTimeout(8500);
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message));
    await page.route('**/*', (route) =>
      route.request().url() === url
        ? route.fulfill({ path: 'index.html', contentType: 'text/html; charset=utf-8' })
        : route.abort(),
    );
    const sound = (state) =>
      page.locator('.ks-sound:visible[data-audio-state="' + state + '"]').waitFor();
    const volume = page.locator('.ks-sound:visible');
    const toggle = page.locator('.ks-language:visible');
    const lang = () => page.locator('html').getAttribute('lang');
    const english = async () => {
      assert.equal(await lang(), 'en');
      const ui = (await page.locator('body').innerText()).replace('中文', '');
      assert.doesNotMatch(ui, /\p{Script=Han}/u);
    };
    const clock = page.locator('.rn-clock strong');
    const ready = () => page.locator('.rn[data-status=ready]').waitFor();
    await page.goto(url);
    await ready();
    assert.ok((await page.title()).includes('Resonance · ' + version));
    assert.equal(await volume.getAttribute('aria-pressed'), 'true');
    await english();
    if (policy === 'no-user-gesture-required') {
      await sound('on');
      console.log('Sound starts on a fresh visit when autoplay is allowed.');
    } else {
      await sound('waiting');
      const first = Number(await clock.innerText());
      await page.waitForFunction(
        (t) => Number(document.querySelector('.rn-clock strong').textContent) > t + 0.15,
        first,
      );
      await page.locator('.rn-moments [data-at="4"]').click();
      await sound('on');
      await toggle.click();
      assert.equal(await lang(), 'zh-CN');
      assert.equal(await clock.innerText(), '04.00');
      await volume.click();
      await sound('muted');
      await page.reload();
      await ready();
      assert.equal(await lang(), 'zh-CN');
      assert.equal(
        await volume.getAttribute('aria-pressed'),
        'true',
        'reload starts with sound enabled',
      );
      await volume.click();
      await sound('muted');
      await page.locator('[data-go=workshop]:visible').click();
      await page.locator('main[data-status=ready]').waitFor();
      await sound('muted');
      await toggle.click();
      assert.equal(await page.locator('main .workname').innerText(), 'Night Orbit');
      for (const tab of await page.locator('main .tabs button').all()) {
        await tab.click();
        await english();
      }
      await volume.click();
      await sound('on');
      await page.locator('[data-go=resonance]:visible').click();
      await ready();
      await sound('on');
      await page.setViewportSize({ width: 375, height: 812 });
      await page
        .getByRole('button', { name: /Butterfly/ })
        .first()
        .click();
      await ready();
      await english();
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      console.log(
        'Gesture unlock, animation clock, saved language, page-scoped mute and mobile layout passed.',
      );
    }
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
}
(async () => {
  for (const policy of ['document-user-activation-required', 'no-user-gesture-required'])
    await check(policy);
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
