// Isolated file:// React harness. Uses a fresh Chrome context with no user data.
'use strict';
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const assert = require('node:assert/strict');
const { chromium } = require('playwright');
const esbuild = require('esbuild');

const root = path.resolve(__dirname, '..');
const short = (pathName) => pathToFileURL(pathName).href;
function fixture() {
  const script = esbuild.buildSync({
    stdin: {
      resolveDir: root,
      loader: 'tsx',
      contents: `
      import {useState,useMemo} from 'react'
      import {createRoot} from 'react-dom/client'
      import {LanguageProvider} from './src/language'
      import {example} from './src/workshop/examples'
      import {replay} from './src/workshop/model'
      import {run} from './src/workshop/ensemble'
      import {useLibrary,Library} from './src/workshop/library'
      function Editor(){
       const [log,edit]=useState({version:'kinetica/history/1',initial:example('iris'),actions:[]})
       const scene=useMemo(()=>replay(log),[log])
       const r=useMemo(()=>run(scene),[scene])
       const l=useLibrary(log,edit,r)
       const send=(action)=>edit({...log,actions:[...log.actions,action]})
       return <><div id="label">{scene.title}</div><div id="status">{l.status}</div><div id="log">{log.actions.length}</div>
         <button id="library" onClick={l.open}>作品库</button>
         <button id="one" onClick={()=>send({op:'title',title:'分支甲'})}>甲</button>
         <button id="two" onClick={()=>send({op:'title',title:'分支乙'})}>乙</button>
         <button id="dyn" onClick={()=>send({op:'load',scene:example('lyra')})}>动力学</button>
         <button id="undo" onClick={()=>edit({...log,actions:log.actions.slice(0,-1)})}>撤销</button>
         <button id="burst" onClick={()=>edit({...log,actions:Array.from({length:80},(_,i)=>({op:'title',title:'极限'+i}))})}>多次修改</button>
         <Library library={l}/>
       </>
      }
      createRoot(document.getElementById('demo')).render(<LanguageProvider><Editor/></LanguageProvider>)
    `,
    },
    bundle: true,
    write: false,
    minify: true,
    target: 'es2022',
    jsx: 'automatic',
    define: { 'process.env.NODE_ENV': '"production"' },
  }).outputFiles[0].text;
  const css = ['app.css', 'library.css']
    .map((f) => fs.readFileSync(path.join(root, 'src/workshop', f), 'utf8'))
    .join('\n');
  return (
    '<!doctype html><meta charset="utf-8"><style>' +
    css +
    '</style><div id="demo"></div><script>' +
    script.replace(/<\/script/gi, '<\\/script') +
    '</script>'
  );
}
async function run() {
  const html = fixture();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kinetica-library-'));
  const files = ['index.html', 'workshop.html'].map((n) => path.join(dir, n));
  for (const f of files) fs.writeFileSync(f, html, { flag: 'wx' });
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const errors = [],
    passed = [];
  const ctx = await browser.newContext({ viewport: { width: 1250, height: 830 } });
  async function page({ file = 0, blocked = [], use = ctx } = {}) {
    const p = await use.newPage();
    await p.addInitScript(() => {
      try {
        localStorage.setItem('kinetica.language', 'zh-CN');
      } catch {}
    });
    p.setDefaultTimeout(4500);
    p.on('pageerror', (e) => errors.push(e.message));
    if (blocked.length)
      await p.addInitScript((names) => {
        for (const k of names)
          Object.defineProperty(window, k, {
            get() {
              throw new DOMException('Blocked', 'SecurityError');
            },
          });
      }, blocked);
    await p.goto(short(files[file]));
    await ready(p);
    return p;
  }
  const ready = (p) =>
    p.waitForFunction(
      () =>
        document.querySelector('#status') &&
        !/读取|保存中/.test(document.querySelector('#status').textContent),
    );
  const check = async (p, title, count) => {
    await ready(p);
    assert.equal(await p.locator('#label').textContent(), title);
    assert.equal(await p.locator('#log').textContent(), String(count));
  };
  const version = async (p, title) => {
    await p.locator('#library').click();
    await p.locator('#kl-name').fill(title);
    await p.getByRole('button', { name: '保存快照' }).click();
    await p.locator('.kl-info strong').filter({ hasText: title }).first().waitFor();
  };
  const close = (p) => p.getByRole('button', { name: '关闭作品库' }).click();
  const number = (p, n) =>
    p.waitForFunction((count) => document.querySelectorAll('.kl-card').length === count, n);
  try {
    const a = await page();
    await check(a, '鸢尾星盘', 0);
    await a.locator('#one').click();
    await a.reload();
    await check(a, '分支甲', 1);
    passed.push('reload-immediately');
    const b = await page({ file: 1 });
    await check(b, '分支甲', 1);
    await b.locator('#two').click();
    await check(b, '分支乙', 2);
    await check(a, '分支甲', 1);
    await a.locator('#dyn').click();
    await check(a, '弦月谐振仪', 2);
    const c = await page();
    await check(c, '弦月谐振仪', 2);
    await c.locator('#library').click();
    await c.getByRole('button', { name: /自动草稿/ }).click();
    await number(c, 3);
    assert.equal(await c.locator('.kl-info strong').filter({ hasText: '分支乙' }).count(), 1);
    const stale = c.locator('.kl-card').filter({ hasText: '分支乙' });
    await stale.getByText('删除', { exact: true }).click();
    // A second tab modifies its own draft while the confirmation is visible.
    await b.locator('#one').click();
    await check(b, '分支甲', 3);
    await stale.getByText('确认删除', { exact: true }).click();
    await c.locator('.kl-feedback').filter({ hasText: '记录已变化' }).waitFor();
    await number(c, 3);
    passed.push('reject-stale-delete');
    await close(c);
    await c.locator('#undo').click();
    await check(c, '分支甲', 1);
    passed.push('adjacent-file', 'tabs-independent', 'latest-draft', 'dynamics', 'undo-after-restore');
    await version(c, '第一版');
    await close(c);
    await c.locator('#dyn').click();
    await version(c, '弦月变奏');
    await number(c, 2);
    assert.equal(await c.locator('.kl-card svg polyline').count(), 4);
    const first = c.locator('.kl-card').filter({ hasText: '第一版' });
    await first.locator('.kl-look').click();
    assert.match(await first.locator('.kl-detail').textContent(), /已保留 1 步操作/);
    await c.keyboard.press('Escape');
    await first.locator('.kl-detail').waitFor({ state: 'detached' });
    passed.push('inspect-before-opening');
    await first.getByText('复制', { exact: true }).click();
    await number(c, 3);
    if (process.env.LIBRARY_TEST_SCREENSHOT)
      await c.screenshot({ path: process.env.LIBRARY_TEST_SCREENSHOT });
    const copy = c.locator('.kl-card').filter({ hasText: '第一版 副本' });
    await copy.getByText('删除', { exact: true }).click();
    await copy.getByText('取消', { exact: true }).click();
    await number(c, 3);
    await copy.getByText('删除', { exact: true }).click();
    await copy.getByText('确认删除', { exact: true }).click();
    await number(c, 2);
    await c.setViewportSize({ width: 360, height: 740 });
    assert.equal(await c.locator('.kl-page').evaluate((el) => el.scrollWidth <= el.clientWidth), true);
    await first.getByText('打开', { exact: true }).click();
    await check(c, '分支甲', 1);
    await c.reload();
    await check(c, '分支甲', 1);
    passed.push(
      'named-snapshots',
      'path-thumbnails',
      'copy',
      'delete-cancel-confirm',
      'mobile',
      'open-snapshot',
    );
    await c.locator('#burst').click();
    await c.reload();
    await check(c, '极限79', 80);
    await c.evaluate(() => {
      const id = 'a'.repeat(32);
      const key = 'kinetica.v07@' + new URL('.', location.href).pathname + '|' + id;
      localStorage.setItem(
        key,
        JSON.stringify({
          id,
          kind: 'draft',
          saved: Date.now() + 200000,
          name: '',
          history: '{"bad":true}',
        }),
      );
    });
    await c.reload();
    await check(c, '极限79', 80);
    assert.match(await c.locator('#status').textContent(), /异常/);
    passed.push('80-actions', 'skip-broken-log');
    const d = await page({ blocked: ['indexedDB'], use: await browser.newContext() });
    await d.locator('#one').click();
    await d.reload();
    await check(d, '分支甲', 1);
    assert.match(await d.locator('#status').textContent(), /备用/);
    await version(d, '无数据库');
    await close(d);
    const e = await page({ blocked: ['indexedDB', 'localStorage'], use: await browser.newContext() });
    await e.locator('#two').click();
    await check(e, '分支乙', 1);
    assert.match(await e.locator('#status').textContent(), /请导出/);
    passed.push('localStorage-fallback', 'no-storage-warning');
    assert.deepEqual(errors, []);
    console.log(
      JSON.stringify(
        { browser: browser.version(), environment: 'isolated React file:// harness', passed, errors },
        null,
        2,
      ),
    );
  } finally {
    await browser.close();
    for (const f of files) fs.unlinkSync(f);
    fs.rmdirSync(dir);
  }
}
run().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
