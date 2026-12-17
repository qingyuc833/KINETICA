const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const { chromium } = require('playwright');
const { version } = require('../package.json');

async function run() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const report = {
    version,
    browser: browser.version(),
    automated: true,
    errors: [],
    requests: [],
    passed: [],
    widths: [],
  };
  const ok = (name) => {
    report.passed.push(name);
    console.log(name);
  };
  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 },
      reducedMotion: 'reduce',
    });
    page.setDefaultTimeout(6500);
    page.on('pageerror', (err) => report.errors.push(err.message));
    page.on('request', (r) => {
      if (/^https?:/.test(r.url())) report.requests.push(r.url());
    });
    const home = pathToFileURL(path.resolve('index.html')).href;
    const lab = page.locator('.rn');
    const work = page.locator('main');
    const ready = (root) => root.locator('xpath=self::*[@data-status="ready"]').waitFor();
    const bar = page.locator('.ks-bar:visible');
    const show = (id) => bar.locator('[data-go="' + id + '"]').click();
    const importFile = (file) => bar.locator('input[type=file]').setInputFiles(file);
    const workTitle = async (title) => {
      await page.waitForFunction(
        (name) => document.querySelector('main .workname')?.textContent === name,
        title,
      );
      await ready(work);
    };
    const json = (raw) => ({
      name: 'sample.json',
      mimeType: 'application/json',
      buffer: Buffer.from(raw),
    });
    const examples = (name) => 'examples/' + name + '.json';
    const labKey = 'kinetica.resonance.v1@' + new URL('.', home).pathname + '|twins';
    const stored = (key = labKey) => page.evaluate((k) => localStorage.getItem(k), key);
    await page.addInitScript(() => localStorage.setItem('kinetica.language', 'zh-CN'));
    await page.goto(home);
    await ready(lab);
    await lab.locator('.rn-moments [data-at="4"]').click();
    await lab.locator('[title="试听 A 组"]').click();
    await lab.locator('[title="暂停"]').click();
    await lab.locator('[title="试听 A 组"]').click();
    await lab.locator('[title="暂停"]').waitFor();
    await lab.locator('[title="静音"]').click();
    await lab.locator('.rn-moments [data-at="8"]').click();
    assert.equal(await lab.locator('[data-at="8"]').getAttribute('aria-pressed'), 'true');
    ok('暂停后再次试听当前声部，观察时刻同步高亮');

    await importFile(examples('v07/lyra'));
    await workTitle('弦月谐振仪');
    await work.locator('.timeline').press('Home');
    await work.locator('.timeline').press('Shift+ArrowRight');
    await work.locator('.timeline[aria-valuenow="1.00"]').waitFor();
    await show('resonance');
    await ready(lab);
    assert.equal(await lab.locator('.rn-clock strong').innerText(), '08.00');
    await show('workshop');
    await workTitle('弦月谐振仪');
    assert.equal(await work.locator('.clock b').innerText(), '01.00');
    ok('实验页导入工坊作品，键盘定位和往返切换保留两处进度');

    await importFile(json('{'));
    await work.locator('.toast').filter({ hasText: '没有导入' }).waitFor();
    await workTitle('弦月谐振仪');
    await importFile(examples('v08/butterfly-gesture'));
    await page.waitForSelector('.rn[data-rig=butterfly][data-status=ready]');
    assert.equal(await lab.locator('.rn-pin').count(), 2);
    await importFile(json('{"version":"kinetica/history/1","actions":[]}'));
    await lab.locator('.rn-notice').filter({ hasText: '没有导入' }).waitFor();
    assert.equal(await lab.locator('.rn-pin').count(), 2);
    await importFile(examples('v07/clock-history'));
    await workTitle('水钟');
    await work.locator('[title="撤销 Ctrl+Z"]').click();
    await work.locator('[title="重做 Ctrl+Y"]').click();
    await workTitle('水钟');
    await page.reload();
    await workTitle('水钟');
    ok('工坊页导入实验，实验页导入历史并恢复，损坏的文件不会切页或替换内容');

    await show('resonance');
    await ready(lab);
    // Leave before the worker can publish, and reload without revisiting the lab.
    await page.evaluate(() => {
      document.querySelector('.rn-kicks button').click();
      document.querySelector('.rn [data-go=workshop]').click();
    });
    await work.waitFor();
    assert.ok(await stored(labKey + '|pending'));
    await page.reload();
    await workTitle('水钟');
    await show('resonance');
    await ready(lab);
    const previous = await stored();
    assert.equal(JSON.parse(previous).kicks.length, 1);
    assert.equal(await stored(labKey + '|pending'), null);
    ok('拨动后立即切走并刷新，未完成的计算可恢复');

    const extreme = JSON.parse(previous);
    Object.assign(extreme.params, { l2: 0.25, m2: 0.25, a2: 0 });
    extreme.kicks = Array.from({ length: 5 }, () => ({ bob: 2, frame: 0, jx: 2, jy: 0 }));
    await importFile(json(JSON.stringify(extreme)));
    await page.waitForSelector('.rn[data-status=failed]');
    await lab.locator('.rn-notice').filter({ hasText: '角速度' }).waitFor();
    assert.equal(await stored(), previous);
    assert.equal(await stored(labKey + '|pending'), null);
    await page.reload();
    await ready(lab);
    assert.equal(await lab.locator('.rn-pin').count(), 1);
    ok('超出积分范围的冲量会提示，刷新后仍能恢复上次成功结果');

    const widths = [
      320, 360, 390, 430, 610, 720, 721, 768, 800, 801, 920, 921, 960, 961, 1024, 1120, 1121, 1280, 1366,
      1440, 1920,
    ];
    for (const space of ['resonance', 'workshop']) {
      if (space === 'workshop') {
        await show(space);
        await workTitle('水钟');
      }
      for (const width of widths) {
        const height = width < 700 ? 844 : width > 1400 ? 900 : 720;
        await page.setViewportSize({ width, height });
        await page.evaluate(
          () =>
            new Promise((resolve) =>
              requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
            ),
        );
        const over = await page.evaluate(() =>
          Array.from(
            document.querySelectorAll(
              'body,.ks-bar,.ks-doc,.ks-tabs,.ks-actions,.rn-space,.rn-shelf,.rn-transport,.rn-inspector,.rn-screen,.rn-overline,.rn-end,main,.stage,.stageTop,nav,footer,.scroll',
            ),
          )
            .filter((e) => e.clientWidth && e.scrollWidth > e.clientWidth + 1)
            .map((e) => [e.className || e.tagName, e.clientWidth, e.scrollWidth]),
        );
        assert.deepEqual(over, [], space + ' @ ' + width + ': ' + JSON.stringify(over));
        assert.equal(await bar.locator('[aria-current=page]').getAttribute('data-go'), space);
        assert.equal(await bar.locator('[data-go]:visible').count(), 2);
        if (space === 'workshop')
          assert.ok(
            await work
              .locator('.workname span')
              .evaluate((e) => e.clientWidth > 0 && e.scrollWidth <= e.clientWidth),
            'short title clipped @ ' + width,
          );
        if (space === 'resonance' && width > 920)
          assert.ok(
            await lab
              .locator('.rn-end')
              .evaluate((e) => e.getBoundingClientRect().bottom <= innerHeight + 1),
          );
      }
    }
    report.widths = widths;
    ok('两个工作区均验证导航、文件栏、时间轴与面板宽度');
    assert.deepEqual(report.errors, []);
    assert.deepEqual(report.requests, []);
    fs.mkdirSync('evidence/v08', { recursive: true });
    fs.writeFileSync('evidence/v08/integration.json', JSON.stringify(report, null, 2) + '\n');
  } finally {
    await browser.close();
  }
}
run().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
