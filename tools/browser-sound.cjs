'use strict';
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const { resolve } = require('node:path');
const { pathToFileURL } = require('node:url');

// Observe the workshop's real Web Audio output after its faders, without
// recording system audio or changing the user's audio device settings.
function installMeter() {
  localStorage.setItem('kinetica.language', 'zh-CN');
  localStorage.setItem('kinetica.sound', 'muted'); // Previous releases persisted this.
  const connect = AudioNode.prototype.connect;
  let analyser;
  AudioNode.prototype.connect = function (destination, ...rest) {
    if (destination !== this.context.destination) return connect.call(this, destination, ...rest);
    if (!analyser || analyser.context !== this.context) {
      analyser = this.context.createAnalyser();
      connect.call(analyser, destination);
    }
    connect.call(this, analyser, ...rest);
    return destination;
  };
  window.meter = {
    suspend: () => analyser.context.suspend(),
    peak: () => {
      if (!analyser || analyser.context.state !== 'running') return 0;
      const samples = new Float32Array(analyser.fftSize);
      analyser.getFloatTimeDomainData(samples);
      return samples.reduce((peak, v) => Math.max(peak, Math.abs(v)), 0);
    },
  };
}
async function run(blocked) {
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    args: [
      '--autoplay-policy=' +
        (blocked ? 'document-user-activation-required' : 'no-user-gesture-required'),
    ],
  });
  try {
    const p = await browser.newPage({
      viewport: blocked ? { width: 320, height: 640 } : { width: 1366, height: 800 },
      hasTouch: blocked,
      isMobile: blocked,
      reducedMotion: 'no-preference',
    });
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.setDefaultTimeout(6500);
    await p.addInitScript(installMeter);
    await p.goto(pathToFileURL(resolve('workshop.html')).href);
    const button = p.locator('footer .ks-sound');
    const click = (selector) => p.locator(selector).click();
    const toggle = () => (blocked ? button.tap() : button.click());
    const ready = () => p.locator('main[data-audio=ready]').waitFor();
    const time = async () => Number(await p.locator('.clock b').innerText());
    const state = async (value) => {
      await p.locator('footer .ks-sound[data-audio-state=' + value + ']').waitFor();
      assert.equal(await button.getAttribute('aria-pressed'), String(value !== 'muted'));
      assert.ok(await button.isEnabled());
    };
    const audible = () => p.waitForFunction(() => window.meter.peak() > 0.001);
    const silent = async () => {
      // Allow for the 55 ms fade and the analyser's trailing sample window.
      await p.waitForTimeout(180);
      assert.equal(await p.evaluate(() => window.meter.peak()), 0);
    };
    await ready();
    if (blocked) {
      await state('waiting');
      await toggle();
      await state('muted');
      await click('.ks-language:visible');
      await silent();
      await toggle();
    }
    await state('on');
    await audible();
    await toggle();
    await state('muted');
    const t = await time();
    await silent();
    assert.ok((await time()) > t, 'muting does not pause the clock');
    await toggle();
    await audible();
    await p.evaluate(() => window.meter.suspend());
    await state('waiting');
    await toggle();
    await state('muted');
    await toggle();
    await state('on');
    await audible();
    await click('footer .run');
    await silent();
    const at = await time();
    await toggle();
    await toggle();
    await silent();
    assert.equal(await time(), at, 'unmuting does not resume a paused timeline');

    await click('[data-tool=motor]');
    await click('[data-anchor=B]');
    await toggle();
    await state('muted');
    assert.match(await p.locator('#wk-hint').innerText(), /2\/2/, 'placement still in progress');
    await p.reload();
    await ready();
    assert.equal(await button.getAttribute('aria-pressed'), 'true', 'reload resets mute');
    if (!blocked) await audible();

    // Toggle during the render gap before the worker can respond.
    const during = await p.evaluate(async () => {
      document.querySelector('.ks-local button:first-child').click();
      await Promise.resolve();
      const sound = document.querySelector('footer .ks-sound');
      const status = document.querySelector('main').dataset.status;
      sound.click();
      return [status, sound.disabled];
    });
    assert.deepEqual(during, ['working', false]);
    await state('muted');
    await p.locator('main[data-status=ready]').waitFor();
    await toggle();
    await state('on');
    assert.match(await p.locator('.toast').innerText(), /装上画笔/);
    await click('[data-start=arm]');
    await p.locator('main[data-status=ready]').waitFor();
    await toggle();
    await state('muted');
    await click(blocked ? '[data-quick=pen]' : '.wk-first-pen');
    await ready();
    await state('muted');
    await p.keyboard.press('r');
    await silent();
    await toggle();
    await audible();
    await click('footer .run');
    await click('.tabs button:nth-child(3)');
    const level = p.locator('input[type=number][aria-label="音量"]');
    await level.fill('0');
    await level.press('Enter');
    await ready();
    await toggle();
    await toggle();
    await state('on');
    assert.match(await p.locator('.toast').innerText(), /合奏/);
    assert.equal(await level.inputValue(), '0', 'unmuting must preserve per-pen volume');
    assert.deepEqual(errors, []);
    console.log(
      (blocked ? 'Mobile with gesture required' : 'Desktop with autoplay') +
        ' passed default-on, real output, suspended context, mute, pause, placement, reload and recompute checks.',
    );
  } finally {
    await browser.close();
  }
}
(async () => {
  await run(false);
  await run(true);
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
