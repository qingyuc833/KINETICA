const { chromium } = require('playwright'),
  fs = require('node:fs'),
  path = require('node:path'),
  url = require('node:url'),
  crypto = require('node:crypto'),
  assert = require('node:assert/strict');
const k = require('../resonance-core.cjs'),
  dest = 'evidence/v08/';
const hash = (b) => crypto.createHash('sha256').update(b).digest('hex');
async function run() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const info = { chrome: browser.version(), steps: [], errors: [], connections: [] };
  const ok = (label) => {
    info.steps.push(label);
    console.log(label);
  };
  fs.mkdirSync(dest, { recursive: true });
  const context = await browser.newContext({
    deviceScaleFactor: 1,
    viewport: { width: 1440, height: 900 },
    acceptDownloads: true,
  });
  await context.addInitScript(() => localStorage.setItem('kinetica.language', 'zh-CN'));
  const page = await context.newPage();
  const get = (s) => page.locator(s),
    click = (s) => get(s).first().click(),
    title = (v) => click('[title="' + v + '"]'),
    ready = () => page.waitForSelector('.rn[data-status="ready"]'),
    at = async (v) => {
      await get('.rn-moments')
        .getByText(v + ' s', { exact: true })
        .click();
      await page.waitForFunction((v) => +document.querySelector('.rn-clock strong').innerText === v, v);
    };
  const snap = async (name) => {
    await page.mouse.move(1, 1);
    await page.waitForTimeout(180);
    await page.screenshot({ path: dest + name + '.png' });
  };
  const read = () => page.evaluate(() => document.querySelector('.rn-clock strong').innerText);
  const print = async () =>
    hash(
      await get('.rn-screen canvas')
        .nth(1)
        .evaluate((c) => c.toDataURL()),
    );
  const pick = async (n) => {
    await get('.rn-select button').nth(n).click();
    await ready();
  };
  const download = async (i) => {
    await title('导出实验');
    const [d] = await Promise.all([page.waitForEvent('download'), get('.rn-output').nth(i).click()]);
    const bytes = fs.readFileSync(await d.path());
    await d.delete();
    return bytes;
  };
  const data = async () => k.loadSession((await download(0)).toString());
  const inputs = get('.rn input[type=file]');
  page.setDefaultTimeout(5500);
  page.on('pageerror', (e) => info.errors.push(e.message));
  page.on('console', (m) => {
    if (m.type() === 'error') info.errors.push(m.text());
  });
  page.on('request', (r) => {
    if (/^https?:/.test(r.url())) info.connections.push(r.url());
  });
  const home = url.pathToFileURL(path.resolve('index.html')).href;
  try {
    await page.goto(home);
    await ready();
    assert.equal(await page.title(), 'KINETICA　共振实验 · ' + require('../package.json').version);
    await at(4);
    assert.deepEqual(await data(), k.start('twins'));
    assert.equal(await get('.rn-share b').nth(2).innerText(), '97.8%');
    await snap('transfer');
    await at(8);
    const first = await print();
    await at(15);
    assert.notEqual(await print(), first);
    await snap('twins');
    await at(4);
    await at(8);
    assert.equal(await print(), first);
    ok('双生分项能量与合绘回放像素一致');
    await pick(3);
    await at(4);
    await snap('comparison');
    assert.equal(await get('.rn-share b').last().innerText(), '0.0%');
    await title('试听 B 组');
    await ready();
    await at(4);
    const wav = await download(2);
    assert.equal(hash(wav), hash(k.KMusic.wav(k.render(k.trial(k.start('twins')).notesB))));
    await title('试听 A 组');
    await ready();
    await at(4);
    await title('静音');
    ok('无弹簧对照与 B 组实际音轨一致');
    const cv = get('.rn-machine');
    const box = await cv.boundingBox(),
      point = await cv.evaluate((c) => JSON.parse(c.dataset.balls).two);
    const x = box.x + point.x,
      y = box.y + point.y;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + 78, y - 38, { steps: 3 });
    await snap('arrow');
    await page.mouse.move(x + 78, y - 38);
    const now = Date.now();
    await page.mouse.up();
    await ready();
    info.releaseToReadyMs = Date.now() - now;
    await page.waitForFunction(() => +document.querySelector('.rn-clock strong').innerText > 4.03);
    await at(8);
    const changed = await data();
    assert.equal(changed.kicks.length, 1);
    assert.equal(changed.kicks[0].frame, 960);
    assert.equal(changed.kicks[0].bob, 2);
    assert.ok(changed.kicks[0].jx > 0 && changed.kicks[0].jy > 0);
    const csv = await download(3);
    const rows = csv.toString().split('\r\n'),
      reference = k.sampleCSV(k.trial(changed)).split('\r\n');
    assert.equal(rows.length, 3842);
    assert.equal(rows[0], reference[0]);
    const diff = Array(34).fill(0);
    for (let i = 1; i < rows.length; i++) {
      const fields = rows[i].split(',').map(Number),
        expected = reference[i].split(',').map(Number);
      assert.equal(fields.length, 34);
      fields.forEach((v, j) => {
        assert.ok(Number.isFinite(v));
        diff[j] = Math.max(diff[j], Math.abs(v - expected[j]));
      });
    }
    info.maxAbsoluteDifferenceByColumn = Object.fromEntries(
      rows[0].split(',').map((s, i) => [s, diff[i]]),
    );
    assert.ok(Math.max(...diff) < 1e-9, JSON.stringify(diff));
    await pick(2);
    const edited = await print();
    assert.notEqual(edited, first);
    await title('撤销');
    await ready();
    assert.deepEqual(await data(), k.start('twins'));
    assert.equal(await print(), first);
    await title('重做');
    await ready();
    assert.equal(await print(), edited);
    ok('拖动摆球、定帧冲量、撤销重做与 CSV 双组全部采样一致');
    await page.reload();
    await ready();
    await at(8);
    assert.deepEqual(await data(), changed);
    assert.equal(await print(), edited);
    await title('重置当前实验');
    await ready();
    await at(8);
    assert.equal(await print(), first);
    await inputs.setInputFiles({
      name: 'replay.json',
      mimeType: 'application/json',
      buffer: Buffer.from(JSON.stringify(changed)),
    });
    await ready();
    await at(8);
    assert.deepEqual(await data(), changed);
    assert.equal(await print(), edited);
    assert.equal(hash(await download(3)), hash(csv));
    await inputs.setInputFiles({
      name: 'invalid.json',
      mimeType: 'application/json',
      buffer: Buffer.from('{"version":"kinetica/2"}'),
    });
    await page.waitForSelector('.rn-notice');
    assert.deepEqual(await data(), changed);
    const img = await download(1);
    assert.equal(img.readUInt32BE(16), 2400);
    assert.equal(img.readUInt32BE(20), 2400);
    fs.writeFileSync(dest + 'gesture.png', img);
    ok('自动恢复与工程导入重放、拒绝错误文件、2400 px 图版');
    await pick(1);
    await at(0);
    assert.equal(await get('.rn-sub span').innerText(), '0.1309 mm');
    await at(12);
    assert.equal(await get('.rn-sub span').innerText(), '2.150 m');
    await snap('butterfly');
    await get('.rn-steps button').nth(2).click();
    await ready();
    assert.equal((await data()).delta, 0.1);
    await title('撤销');
    await ready();
    assert.equal(await get('.rn-sub span').innerText(), '2.150 m');
    await click('.rn-release summary');
    await get('input[aria-label="第一杆初角"]').press('ArrowLeft');
    await ready();
    assert.equal((await data()).params.a1, 119);
    await title('撤销');
    await ready();
    await page.keyboard.press('r');
    await page.waitForFunction(() => +document.querySelector('.rn-clock strong').innerText < 1);
    await get('.rn-kicks button').first().click();
    await ready();
    const replay = await data();
    assert.equal(replay.kicks.length, 1);
    assert.ok(replay.kicks[0].frame < 240);
    ok('蝴蝶 0.01° 实验、改变对照、修改初角、播放中拨动');
    await at(12);
    await title('专注模式 F');
    await page.waitForSelector('.rn-full');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.rn:not(.rn-full)');
    await get('.rn-ruler button').last().click();
    assert.equal(await read(), '16.00');
    await title('重播');
    await page.waitForFunction(() => +document.querySelector('.rn-clock strong').innerText < 1);
    await title('暂停');
    await at(12);
    await click('.rn [data-go=workshop]');
    await page.waitForSelector('main[data-status=ready][data-audio=ready]');
    await title('回到共振实验');
    await ready();
    assert.equal(await read(), '12.00');
    assert.deepEqual(await data(), replay);
    await pick(0);
    assert.deepEqual(await data(), changed);
    ok('专注模式、到达结尾后重播、工坊往返与独立实验草稿');
    await pick(1);
    await title('重置当前实验');
    await ready();
    await at(12);
    for (const [w, h] of [
      [1280, 720],
      [1024, 768],
      [390, 844],
      [360, 740],
    ]) {
      await page.setViewportSize({ width: w, height: h });
      await page.waitForTimeout(150);
      const over = await page.evaluate(() =>
        Array.from(
          document.querySelectorAll('.rn-bar,.rn-space,.rn-side,.rn-transport,.rn-screen,.rn-shelf'),
        )
          .filter((e) => e.scrollWidth > e.clientWidth + 1)
          .map((e) => [e.className, e.scrollWidth, e.clientWidth]),
      );
      assert.deepEqual(over, []);
      if (w === 390) await snap('mobile');
    }
    ok('四种窗口宽度，横向无溢出');
    await title('小挑战');
    await title('四题盲听');
    const blind = get('.rn-blind');
    await blind.waitFor();
    assert.ok(await blind.evaluate((d) => d.scrollWidth <= d.clientWidth + 1));
    await snap('listening');
    for (const ch of ['A', 'B', 'X']) {
      await blind.getByRole('button', { name: '播放 ' + ch, exact: true }).click();
      await page.waitForTimeout(800);
    }
    for (let j = 0; j < 4; j++) {
      await blind.getByText(j === 0 ? 'X 是 A' : '无法判断', { exact: true }).click();
      await blind.getByText(j === 3 ? '查看结果' : '下一题', { exact: true }).click();
    }
    await blind.getByText('盲听结果', { exact: true }).waitFor();
    const [dl] = await Promise.all([
      page.waitForEvent('download'),
      blind.getByText('下载记录', { exact: true }).click(),
    ]);
    const answers = JSON.parse(fs.readFileSync(await dl.path(), 'utf8'));
    assert.equal(answers.version, 'kinetica/abx/1');
    assert.equal(answers.trials.length, 4);
    assert.equal(answers.trials[0].matched, answers.trials[0].correct === 'A');
    assert.ok(Object.values(answers.trials[0].playback).every((x) => x.longestMs >= 600));
    assert.ok(answers.trials.slice(1).every((x) => x.matched === null));
    await dl.delete();
    await page.keyboard.press('Escape');
    await blind.waitFor({ state: 'hidden' });
    info.blind = { automated: true, manualParticipants: 0 };
    ok('四题盲听播放、跳过和本地导出，测试回答已丢弃');
    await page.setViewportSize({ width: 1440, height: 900 });
    await pick(0);
    await title('重置当前实验');
    await ready();
    info.performance = await page.evaluate(async () => {
      const times = [],
        indices = [];
      const start = performance.now();
      while (performance.now() - start < 1800) {
        await new Promise((resolve) => requestAnimationFrame(resolve));
        times.push(performance.now());
        indices.push(+document.querySelector('.rn-plot input').value);
      }
      return {
        ms: times.at(-1) - start,
        callbacks: times.length,
        distinctSamples: new Set(indices).size,
      };
    });
    assert.ok(info.performance.distinctSamples > 40);
    const another = await page.context().newPage();
    await another.goto(home);
    await another.waitForSelector('.rn[data-status=ready]');
    await another.locator('.rn-kicks button').first().click();
    await another.waitForSelector('.rn[data-status=ready]');
    await get('.rn-end').filter({ hasText: '别处已更新，请导出此稿' }).waitFor();
    await title('重置当前实验');
    await ready();
    await another.reload();
    await another.waitForSelector('.rn[data-status=ready]');
    assert.equal(await another.locator('.rn-pin').count(), 1);
    await another.close();
    ok('相邻标签页修改后不会被旧草稿覆盖');
    assert.deepEqual(info.connections, []);
    assert.deepEqual(info.errors, []);
    ok('本机浏览器回调、零外部请求、零脚本错误');
    fs.writeFileSync(dest + 'browser.json', JSON.stringify(info, null, 2) + '\n');
    console.log(info);
  } catch (e) {
    console.log(info);
    console.log((await page.locator('body').innerText()).slice(-500));
    throw e;
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
