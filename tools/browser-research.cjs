'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { crc32 } = require('node:zlib');
const { chromium } = require('playwright');
const { generate, score } = require('../research/cli.cjs');
const { solve } = require('../research/baseline.cjs');

// Read the stored entries through the ZIP directory. Do not extract paths.
function checkZip(zip, root, manifest) {
  const end = zip.length - 22;
  assert.equal(zip.readUInt32LE(end), 0x06054b50);
  assert.equal(zip.readUInt16LE(end + 10), 18);
  let pos = zip.readUInt32LE(end + 16),
    offset = 0;
  for (const item of manifest.cases) {
    for (const file of ['release.png', 'signal.wav', 'question.txt']) {
      const name = ['public', item.kind === 'mirror' ? 'quiz' : 'control', item.token, file].join('/');
      assert.equal(zip.readUInt32LE(pos), 0x02014b50);
      assert.equal(zip.readUInt32LE(pos + 42), offset);
      assert.equal(zip.readUInt32LE(offset), 0x04034b50);
      assert.equal(zip.toString('ascii', pos + 46, pos + 46 + name.length), name);
      assert.equal(zip.toString('ascii', offset + 30, offset + 30 + name.length), name);
      const expected = fs.readFileSync(path.join(root, name));
      assert.equal(zip.readUInt32LE(pos + 16), crc32(expected));
      assert.equal(zip.readUInt32LE(offset + 14), crc32(expected));
      assert.equal(zip.readUInt32LE(pos + 24), expected.length);
      offset += 30 + name.length;
      assert.ok(zip.subarray(offset, offset + expected.length).equals(expected), name);
      offset += expected.length;
      pos += 46 + name.length;
    }
  }
  assert.equal(pos, end);
  assert.equal(offset, zip.readUInt32LE(end + 16));
}

async function check(browser, root) {
  const seed = 'r0-浏览器-42';
  generate(root, seed);
  const manifest = JSON.parse(fs.readFileSync(path.join(root, 'private', 'manifest.json')));
  const answers = solve(path.join(root, 'public', 'quiz'));
  const context = await browser.newContext({
    reducedMotion: 'reduce',
    viewport: { width: 1280, height: 800 },
  });
  const errors = [];
  context.on('page', (p) => p.on('pageerror', (e) => errors.push(e.message)));
  context.on('request', (r) => {
    if (/^https?:/.test(r.url())) errors.push(r.url());
  });
  context.setDefaultTimeout(6500);
  const parent = await context.newPage();
  await parent.goto(pathToFileURL(path.resolve('index.html')).href);
  await parent.locator('.rn[data-status=ready]').waitFor();
  await parent.locator('.rn-moments [data-at="4"]').click();
  await parent.locator('.rn-challenges').click();
  const [page] = await Promise.all([
    context.waitForEvent('page'),
    parent.locator('.ch-research').click(),
  ]);
  const find = (s) => page.locator(s);
  const click = (s) => find(s).click();
  const read = (s) => find(s).innerText();
  const tab = (k) => click('[data-tab=' + k + ']');
  const download = async (selector) => {
    const [d] = await Promise.all([page.waitForEvent('download'), click(selector)]);
    return fs.readFileSync(await d.path());
  };
  const json = async (selector) => JSON.parse((await download(selector)).toString('utf8'));
  const upload = (i, value) =>
    find('dialog input[type=file]')
      .nth(i)
      .setInputFiles({
        name: 'input.json',
        mimeType: 'application/json',
        buffer: Buffer.from(JSON.stringify(value)),
      });
  async function layout(width) {
    await page.setViewportSize({ width, height: 740 });
    assert.ok(
      await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth),
      'overflow ' + width,
    );
    if ((await find('html').getAttribute('lang')) === 'en')
      assert.doesNotMatch((await read('body')).replace('中文', ''), /\p{Script=Han}/u);
  }

  await find('[data-start]:enabled').waitFor();
  assert.match(page.url(), /#research$/);
  assert.equal(await find('.rn,.ks-bar,audio').count(), 0);
  assert.equal(await parent.locator('.rn-clock strong').innerText(), '04.00');
  for (const width of [320, 375, 820, 850, 1280]) await layout(width);
  await click('[data-files]');
  await layout(320);
  await find('#seed').fill(seed);
  await click('[data-apply]');
  await find('[role=status]').waitFor();
  const key = await json('[data-private]');
  assert.equal(key.seed, seed);
  assert.equal(key.coreSha256, manifest.coreSha256);
  assert.equal(key.cases.length, 6);
  for (const [i, { x, ...row }] of key.cases.entries()) {
    const { x: expected, ...other } = manifest.cases[i];
    assert.ok(Math.abs(x - expected) < 1e-10);
    assert.deepEqual(row, other);
  }
  checkZip(await download('[data-public]'), root, manifest);
  await click('[data-random]');
  await page.waitForFunction((original) => document.querySelector('#seed').value !== original, seed);
  await upload(1, answers);
  await find('[role=alert]').waitFor();
  assert.match(await read('[role=alert]'), /Unknown/);
  const damaged = structuredClone(manifest);
  damaged.cases[0].x *= 1.3;
  await upload(0, damaged);
  await page.getByText(/does not match/).waitFor();
  await upload(0, manifest);
  await page.waitForFunction((original) => document.querySelector('#seed').value === original, seed);
  await upload(1, answers);
  assert.equal(await read('[data-score]'), '4 / 4');
  await layout(320);
  assert.deepEqual(await json('[data-answers]'), answers);
  await tab('design');
  await click('[data-files]');
  const [first, second] = Object.keys(answers);
  await upload(1, { [first]: answers[first], [second]: { direction: 'maybe' } });
  assert.equal(await read('[data-score]'), '1 / 4');
  assert.equal(await find('[data-status=missing]').count(), 2);
  assert.equal(await find('[data-status=invalid]').count(), 1);

  await tab('design');
  await click('[data-baseline]');
  assert.equal(await read('[data-score]'), '4 / 4');
  await click('[data-run="1"]');
  assert.equal(await read('[data-score]'), '0 / 4');
  assert.match(await read('.detail p'), /Swapping the audio/);
  assert.equal(await find('.review-axis span').first().innerText(), 'Right');
  assert.ok(
    await find('.review .scale').evaluate((el) => {
      const labels = Array.from(el.children, (n) => n.getBoundingClientRect());
      return labels.every((rect, i) => !i || rect.left > labels[i - 1].right);
    }),
  );
  await click('[data-row="2"]');
  await click('.review .actions button:last-child');
  assert.ok([1998, 2066].includes(Number(await find('.timeline input').inputValue())));
  await tab('control');
  assert.equal(await read('.big'), '4.87 cm');
  await click('.explanation .actions button:first-child');
  assert.equal(await read('.big'), '0.00 cm');
  await layout(320);
  await click('.language');
  await layout(390);
  assert.match(await read('h1'), /左球.*右球/);
  assert.match(await read('.explanation'), /起点和听到的节奏都一样/);
  await tab('design');
  await layout(1366);

  for (const mode of ['A', 'V', 'VA', 'swap']) {
    await click('[data-condition=' + mode + ']');
    await click('[data-start]');
    for (let i = 0; i < 4; i++) {
      await layout([320, 390, 860, 1366][i]);
      assert.equal(await find('canvas').count(), mode === 'A' ? 0 : 1);
      assert.equal(await find('audio').count(), mode === 'V' ? 0 : 1);
      assert.equal(await find('nav,.ch-track,.review,[data-score],.plot').count(), 0);
      assert.doesNotMatch(await read('main'), /正确|答错|过零|[0-9a-f]{24}/);
      let audio;
      if (i === 0 && mode !== 'V') {
        audio = await find('audio').elementHandle();
        await click('.sound button');
        await page.waitForFunction(() => document.querySelector('audio').currentTime > 0.025);
        assert.equal(await audio.evaluate((a) => a.duration), 8);
      }
      await click('[data-answer=left]');
      await click('[data-next]');
      if (audio) assert.ok(await audio.evaluate((a) => a.paused && !a.hasAttribute('src')));
      if (i === 0) {
        await click('.trial-nav button:first-child');
        assert.equal(await find('[data-answer=left]').getAttribute('aria-pressed'), 'true');
        await click('.trial-nav button:nth-child(2)');
        assert.equal(await find('[data-answer=left]').getAttribute('aria-pressed'), 'false');
        await click('[data-answer=left]');
        await click('[data-next]');
      }
    }
    assert.equal(await read('[data-score]'), '2 / 4');
    assert.equal(score(manifest, await json('[data-answers]')).correct, 2);
    if (mode !== 'swap') await tab('design');
  }
  const report = await json('[data-report]');
  assert.deepEqual(
    report.runs.map((r) => r.condition),
    ['swap', 'VA', 'V', 'A', 'VA', 'swap', 'VA', 'VA'],
  );
  for (const row of report.runs) assert.deepEqual(score(manifest, row.answers), row.score);
  await page.goto(pathToFileURL(path.resolve('research.html')).href);
  await find('[data-start]:enabled').waitFor();
  await tab('results');
  await find('.empty').waitFor();
  assert.deepEqual(errors, []);
  console.log(
    'Research page, all four conditions, isolated audio, controls, ZIP/CLI parity, scoring and report passed.',
  );
}

(async () => {
  const temp = fs.mkdtempDisposableSync(path.join(os.tmpdir(), 'kinetica-workbench-'));
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    await check(browser, path.join(temp.path, 'cli'));
  } finally {
    await browser.close();
    temp.remove();
  }
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
