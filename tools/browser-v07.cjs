const { chromium } = require('playwright');
const assert = require('node:assert/strict'),
  fs = require('node:fs'),
  path = require('node:path'),
  url = require('node:url'),
  crypto = require('node:crypto');
process.chdir(path.resolve(__dirname, '..'));
const k = require('../workshop-core.cjs');
const data = { automated: true, actions: [], errors: [], network: [] },
  dir = 'evidence/v07/';
fs.mkdirSync(dir, { recursive: true });
const record = (v) => {
  console.log(v);
  data.actions.push(v);
};
async function run() {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  data.chrome = browser.version();
  const p = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 });
  await p.addInitScript(() => localStorage.setItem('kinetica.language', 'zh-CN'));
  const errors = data.errors;
  p.on('pageerror', (e) => errors.push(e.message));
  p.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  p.on('request', (r) => {
    if (/^https?:/.test(r.url())) data.network.push(r.url());
  });
  p.setDefaultTimeout(5500);
  const el = (sel) => p.locator(sel).first(),
    hit = (s) => el(s).click(),
    title = (s) => hit('[title="' + s + '"]'),
    text = (s) => p.getByText(s, { exact: true }).first().click();
  const tool = (s) => hit('[data-tool="' + s + '"]'),
    item = (s) => hit('[data-item="' + s + '"]'),
    ready = async (sound = true) =>
      p.waitForSelector(sound ? 'main[data-status=ready][data-audio=ready]' : 'main[data-status=ready]');
  const name = () => el('.workname').innerText();
  const set = async (label, v) => {
    let input = el('input[type=number][aria-label="' + label + '"]');
    await input.fill(String(v));
    await input.press('Enter');
  };
  const snap = async (key) => {
    await p.mouse.move(1, 1);
    await p.waitForTimeout(260);
    await p.screenshot({ path: dir + key + '.png' });
  };
  const seek = async (f) => {
    const b = await el('.timeline').boundingBox();
    await p.mouse.click(b.x + b.width * f, b.y + 9);
  };
  const download = async (s) => {
    const [d] = await Promise.all([p.waitForEvent('download'), text(s)]);
    const bytes = fs.readFileSync(await d.path());
    await d.delete();
    return JSON.parse(bytes.toString());
  };
  const exportScene = async () => {
    await title('保存与导出');
    const s = await download('工程');
    await title('关闭');
    return s;
  };
  const drag = async (a, b) => {
    await p.mouse.move(...a);
    await p.mouse.down();
    await p.mouse.move(...b, { steps: 8 });
    await p.mouse.up();
  };
  const active = () => el('.clock b').innerText();
  try {
    assert.deepEqual(fs.readFileSync('index.html'), fs.readFileSync('workshop.html'));
    const workbench = url.pathToFileURL(path.resolve('index.html'));
    workbench.hash = 'workshop';
    await p.goto(workbench.href);
    await ready();
    assert.equal(await p.title(), 'KINETICA　自由工坊 · ' + require('../package.json').version);
    assert.equal(await name(), '夜航星环');
    data.fps = await p.evaluate(
      () =>
        new Promise((resolve) => {
          const start = performance.now();
          let frames = 0;
          function frame(t) {
            frames++;
            if (t - start < 3000) requestAnimationFrame(frame);
            else resolve({ frames, duration: t - start, hz: (1000 * frames) / (t - start) });
          }
          requestAnimationFrame(frame);
        }),
    );
    assert.ok(data.fps.hz >= 30);
    await seek(0.73);
    await snap('studio');
    const pixels = () => el('#growth').evaluate((c) => c.toDataURL());
    const init = await pixels();
    await p.waitForTimeout(60);
    assert.equal(await pixels(), init);
    await seek(0.28);
    assert.ok((await pixels()) !== init);
    await seek(0.73);
    assert.ok((await pixels()) === init);
    await text('残影');
    await seek(0.73);
    assert.ok((await pixels()) !== init);
    await text('全图');
    await title('关闭声音');
    await title('开启声音');
    await p.waitForTimeout(200);
    await title('关闭声音');
    await seek(0.994);
    await title('播放');
    await p.waitForSelector('[title=重播]');
    assert.equal(await active(), '16.00');
    await title('重播');
    await p.waitForTimeout(150);
    assert.ok(Number(await active()) < 1);
    await title('暂停');
    record('Workshop route, growth, scrub, trail, pause, audio, finite stop and restart');
    await text('轨迹留底');
    await set('角阻尼', 0.86);
    await ready();
    assert.equal((await exportScene()).parts[2].damping, 0.86);
    await text('分析');
    await snap('contrast');
    await text('恢复原稿');
    await ready();
    assert.equal((await exportScene()).parts[2].damping, 0.11);
    await text('结构');
    await item('C');
    await text('对照实验 · 去掉阻尼');
    await ready();
    await seek(0.48);
    assert.equal((await exportScene()).parts[2].damping, 0);
    assert.equal(await p.locator('.power path[stroke-dasharray]').count(), 1);
    await snap('compare-energy');
    await text('回到对照原稿');
    await ready();
    assert.equal((await exportScene()).parts[2].damping, 0.11);
    record('Damping intervention, live energy graph, zero damping and exact rollback');
    await title('新建空白');
    await ready(false);
    const bounds = await el('#drawing').boundingBox();
    const pt = (x, y) => [bounds.x + bounds.width / 2 + x, bounds.y + bounds.height / 2 - y];
    const tap = async (x, y) => p.mouse.click(...pt(x, y));
    await tool('spring');
    await tap(-145, 90);
    await tap(60, 90);
    await ready(false);
    await tool('pendulum');
    await tap(60, 90);
    await tap(206, -54);
    await ready(false);
    await tool('pen');
    await tap(206, -54);
    await ready();
    const original = await exportScene();
    assert.deepEqual(
      original.parts.map((p) => p.kind),
      ['fixed', 'spring', 'pendulum'],
    );
    assert.equal(original.parts[2].at, original.parts[1].id);
    assert.equal(original.pens[0].on, original.parts[2].id);
    assert.equal(original.pens[0].along, 1);
    await text('结构');
    await hit('[data-effect=grow]');
    await seek(0.48);
    await snap('assembled');
    await title('框选 B');
    await drag(
      [bounds.x + 9, bounds.y + 10],
      [bounds.x + bounds.width - 9, bounds.y + bounds.height - 10],
    );
    await p.waitForSelector('.selectionBar');
    await hit('.selectionBar button');
    await text('复制');
    await ready();
    const duplicate = await exportScene();
    assert.equal(duplicate.parts.length, 6);
    assert.equal(duplicate.pens.length, 2);
    assert.equal(duplicate.parts[4].at, duplicate.parts[3].id);
    assert.equal(duplicate.parts[5].at, duplicate.parts[4].id);
    assert.equal(duplicate.pens[1].on, duplicate.parts[5].id);
    await title('撤销 Ctrl+Z');
    await ready();
    assert.deepEqual(await exportScene(), original);
    await title('重做 Ctrl+Y');
    await ready();
    assert.deepEqual(await exportScene(), duplicate);
    await title('撤销 Ctrl+Z');
    await ready();
    await item(original.parts[0].id);
    await p.keyboard.press('g');
    await p.waitForSelector('.selectionBar');
    await text('删除');
    await text('确认删除');
    await ready(false);
    assert.equal((await exportScene()).parts.length, 0);
    await title('撤销 Ctrl+Z');
    await ready();
    assert.deepEqual(await exportScene(), original);
    record(
      'Blank canvas, snapping, spring and pendulum, box selection, group copy, linked deletion and undo',
    );
    await title('重命名');
    await el('.dialog form input').fill('水钟');
    await text('保存');
    await ready();
    await title('本地作品库');
    await el('input[placeholder="给当前版本起名"]').fill('水钟 A');
    await text('保存快照');
    await p.waitForSelector('.kl-enter');
    await snap('library');
    await title('关闭作品库');
    await p.reload();
    await p.waitForFunction(() => document.querySelector('.workname')?.textContent === '水钟');
    await ready();
    await p.goto(url.pathToFileURL(path.resolve('workshop.html')).href);
    await p.waitForFunction(() => document.querySelector('.workname')?.textContent === '水钟');
    await ready();
    assert.equal(await p.title(), 'KINETICA　自由工坊 · ' + require('../package.json').version);
    record('The standalone workshop opens the draft saved through index.html#workshop');
    await title('新建空白');
    await ready(false);
    await title('本地作品库');
    await hit('.kl-enter');
    await ready();
    assert.equal(await name(), '水钟');
    await title('保存与导出');
    const log = await download('操作记录'),
      s = await download('工程'),
      raw = await download('运动采样'),
      score = await download('事件乐谱');
    assert.deepEqual(k.replay(log), s);
    assert.equal(raw.boundary, 'finite');
    const r = k.run(s);
    const delta = Math.max(...r.tracks[0].raw.map((q, i) => k.dist(q, raw.tracks[0].raw[i])));
    data.maxPosition = delta;
    assert.ok(delta < 1e-6);
    assert.equal(score.notes.length, r.score.notes.length);
    assert.deepEqual(
      score.notes.map((x) => [x.sourceIndex, x.role, x.midi]),
      r.score.notes.map((x) => [x.sourceIndex, x.role, x.midi]),
    );
    assert.deepEqual(log, require('../examples/v07/clock-history.json'));
    assert.deepEqual(s, require('../examples/v07/clock.json'));
    await title('关闭');
    record('Autosave, named snapshot restore, operation log and GUI/CLI parity');
    await el('input[type=file]').setInputFiles('examples/v06/relay.json');
    await ready();
    assert.equal(await name(), '行星协奏');
    await el('input[type=file]').setInputFiles('examples/inside.json');
    await ready();
    assert.match(await name(), /转入/);
    await el('input[type=file]').setInputFiles('examples/v07/lyra.json');
    await ready();
    assert.equal(await name(), '弦月谐振仪');
    await item('B');
    await set('自然长度', 10);
    await p.waitForSelector('main[data-status=invalid]');
    assert.ok(await el('.fault').innerText());
    assert.equal(
      await el('#growth').evaluate((c) =>
        c
          .getContext('2d')
          .getImageData(0, 0, c.width, c.height)
          .data.some((x) => x !== 0),
      ),
      false,
    );
    await title('撤销 Ctrl+Z');
    await ready();
    await p.setViewportSize({ width: 390, height: 844 });
    await text('全图');
    await snap('mobile');
    data.widths = await p.evaluate(() =>
      Array.from(document.querySelectorAll('header,main,.stage,nav,footer,.scroll'), (e) => [
        e.tagName,
        e.scrollWidth,
        e.clientWidth,
      ]),
    );
    data.widths.forEach(([name, x, y]) => assert.ok(x <= y + 1, name));
    record('Legacy files, invalid compression recovery, narrow screen');
    assert.deepEqual(errors, []);
    assert.deepEqual(data.network, []);
    fs.writeFileSync(dir + 'browser.json', JSON.stringify(data, null, 2));
    console.log(JSON.stringify(data));
  } catch (e) {
    console.error(data.errors);
    await p.screenshot({ path: path.join(require('os').tmpdir(), 'debug-lab7.png') });
    console.log((await p.locator('body').innerText()).slice(0, 850));
    throw e;
  } finally {
    await browser.close();
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
