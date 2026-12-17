// The same strict recipe and operation boundaries are used by the UI and CLI.
import { KMotion, type Kind, type Motion } from './motion';
import { KAnalysis } from './analysis';
import { KMusic, type MusicOptions } from './music';
export type ArtOptions = {
  palette: 'lagoon' | 'iris' | 'ember' | 'porcelain';
  width: number;
  twist: number;
  ink: number;
};
export type Work = {
  version: string;
  clock: typeof clock;
  motion: Motion;
  art: ArtOptions;
  music: MusicOptions;
};
export type Run = ReturnType<typeof run>;
const version = 'kinetica/1';
const clock = {
  model: 'ideal-planar/1',
  units: 'mm,s',
  axes: 'x-right,y-up',
  duration: 16,
  hz: 240,
  t0: 0,
};
const defaults = (kind: Kind = 'inside'): Work => ({
  version,
  clock: { ...clock },
  motion:
    kind === 'inside' ? { kind, fixed: 96, wheel: 30, reach: 0.82, phase: 0 } : KMotion.defaults(kind),
  art: { palette: 'lagoon', width: 0.56, twist: 0.9, ink: 0.58 },
  music: { method: 'phrase', transpose: 0, tone: 0.56 },
});
function exact(obj: unknown, keys: string[], label: string) {
  if (
    !obj ||
    typeof obj !== 'object' ||
    Array.isArray(obj) ||
    Object.keys(obj).length !== keys.length ||
    keys.some((k) => !Object.hasOwn(obj, k))
  )
    throw Error(label + ' 字段不完整或包含未定义字段。');
}
function validate(o: Work) {
  exact(o, ['version', 'clock', 'motion', 'art', 'music'], '作品');
  if (o.version !== version) throw Error('不支持的版本。');
  exact(o.clock, Object.keys(clock), '时钟');
  if ((Object.keys(clock) as (keyof typeof clock)[]).some((k) => o.clock[k] !== clock[k]))
    throw Error('时基或坐标系不符合 kinetica/1。');
  KMotion.validate(o.motion);
  exact(o.art, ['palette', 'width', 'twist', 'ink'], '织纹');
  exact(o.music, ['method', 'transpose', 'tone'], '音乐');
  if (!['lagoon', 'ember', 'iris', 'porcelain'].includes(o.art.palette)) throw Error('未知色版。');
  if (!['phrase', 'direct', 'scale'].includes(o.music.method)) throw Error('未知作曲方法。');
  const range = (v: number, a: number, b: number) => Number.isFinite(v) && v >= a && v <= b;
  if (
    !range(o.art.width, 0, 1) ||
    !range(o.art.twist, -1, 1) ||
    !range(o.art.ink, 0, 1) ||
    !range(o.music.tone, 0, 1) ||
    !range(o.music.transpose, -12, 12) ||
    !Number.isInteger(o.music.transpose)
  )
    throw Error('织纹或音乐数值越界。');
  return o;
}
function parse(txt: string) {
  if (typeof txt !== 'string' || new TextEncoder().encode(txt).length > 32768)
    throw Error('作品大小上限为 32 KiB。');
  let obj;
  try {
    obj = JSON.parse(txt.replace(/^\uFEFF/, ''));
  } catch {
    throw Error('无法解析 JSON。');
  }
  return validate(obj);
}
function edit(work: Work, section: 'motion' | 'art' | 'music', part: object) {
  if (
    !['motion', 'art', 'music'].includes(section) ||
    !part ||
    typeof part !== 'object' ||
    Array.isArray(part)
  )
    throw Error('未知操作。');
  const next = { ...work, [section]: { ...work[section], ...part } };
  return validate(next);
}
function run(recipe: Work) {
  validate(recipe);
  const recording = KMotion.sample(recipe.motion),
    analysis = KAnalysis.analyze(recording);
  return { recipe, recording, analysis, score: KMusic.score(analysis, recipe.music) };
}
export const KWork = Object.freeze({ version, defaults, validate, parse, edit, run });
