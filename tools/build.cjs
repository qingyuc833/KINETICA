const es = require('esbuild'),
  fs = require('node:fs');
const common = { bundle: true, target: 'es2022', charset: 'utf8' };
for (const [entry, outfile] of [
  ['core', 'core.cjs'],
  ['workshop/core', 'workshop-core.cjs'],
  ['resonance/core', 'resonance-core.cjs'],
  ['challenge/engine', 'challenge-core.cjs'],
])
  es.buildSync({
    ...common,
    entryPoints: ['src/' + entry + '.ts'],
    platform: 'node',
    format: 'cjs',
    outfile,
  });
if (process.argv.includes('--core')) process.exit(0);
const build = (name, define = {}) =>
  es.buildSync({
    ...common,
    entryPoints: ['src/' + name],
    platform: 'browser',
    format: 'iife',
    write: false,
    minify: true,
    define: { 'process.env.NODE_ENV': '"production"', ...define },
  }).outputFiles[0].text;
// Only the three distinct calibration images need to be encoded at build time.
// Use the CLI's PNG encoder so exported media pass its strict reader, too.
const { png } = require('../research/media.cjs');
const { makeCases, WIDTH, HEIGHT } = require('../challenge-core.cjs');
const pictures = {};
for (const item of makeCases()) {
  const key = item.kind === 'mirror' ? item.target : 'control';
  pictures[key] ??= png(item.pixels, WIDTH, HEIGHT).toString('base64');
}
const js = build('main.tsx', {
  EMBEDDED_WORKER: JSON.stringify(build('workshop/worker.ts')),
  RESONANCE_WORKER: JSON.stringify(build('resonance/worker.ts')),
  R0_PICTURES: JSON.stringify(pictures),
  R0_CORE_SHA: JSON.stringify(
    require('node:crypto')
      .createHash('sha256')
      .update(fs.readFileSync('challenge-core.cjs'))
      .digest('hex'),
  ),
});
const css =
  ['app', 'lab', 'library', 'editing', 'parts']
    .map((n) => fs.readFileSync('src/workshop/' + n + '.css', 'utf8'))
    .join('\n') +
  fs.readFileSync('src/resonance/lab.css', 'utf8') +
  fs.readFileSync('src/challenge/blind.css', 'utf8') +
  fs.readFileSync('src/challenge/challenge.css', 'utf8') +
  fs.readFileSync('src/shell.css', 'utf8') +
  fs.readFileSync('src/responsive.css', 'utf8');
const licenses = ['react', 'react-dom', 'scheduler']
  .map((x) => fs.readFileSync('node_modules/' + x + '/LICENSE', 'utf8'))
  .join('\n');
const favicon =
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="-28 -28 56 56"><circle r="28" fill="#09232e"/>' +
  Array.from(
    { length: 14 },
    (_, i) =>
      '<path fill="#66f2d8" d="M0 -24Q-17 -9 -2 0Q-10 -11 0 -24" transform="rotate(' +
      (i * 360) / 14 +
      ')"/>',
  ).join('') +
  '</svg>';
fs.writeFileSync(
  'workshop.html',
  `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="description" content="Drag a pendulum, watch energy move and hear the motion. Build your own drawing machine in KINETICA, an interactive physics and music playground.">
<meta name="theme-color" content="#091924">
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,${encodeURIComponent(favicon)}">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; worker-src blob:; img-src blob: data:; media-src blob:; base-uri 'none'">
<title>KINETICA　Resonance · ${require('../package.json').version}</title><style id="creator-style">${css}</style>
<style id="research-style" media="not all">${fs.readFileSync('src/research/research.css', 'utf8')}</style></head><body><div id="root"></div>
<script>${js.replace(/<\/script/gi, '<\\/script')}</script><!--\n${licenses}\n--></body></html>`,
);

// Each entry works independently, even if moved away from the other files.
fs.copyFileSync('workshop.html', 'index.html');
fs.copyFileSync('workshop.html', 'research.html');
