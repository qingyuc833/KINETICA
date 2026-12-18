import { prompts, protocol, validate } from '../../research/protocol.cjs';
import { pcm } from '../../research/wav.cjs';
import { version } from '../../package.json';
import { WIDTH, HEIGHT, RATE, type Case } from '../challenge/engine';
import { HZ } from '../resonance/session';
import { type Pack, hex, prepare } from './experiment';
import { type Entry, zip } from './archive';

declare const R0_PICTURES: Record<string, string>;
declare const R0_CORE_SHA: string;

export function download(name: string, blob: Blob) {
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
export function saveJSON(name: string, data: unknown) {
  download(name, new Blob([JSON.stringify(data, null, 2) + '\n'], { type: 'application/json' }));
}

export async function readJSON(file: File): Promise<unknown> {
  if (file.size > 65536) throw Error('文件超过 64 KiB。');
  try {
    return JSON.parse(await file.text());
  } catch {
    throw Error('请选择有效的 UTF-8 JSON 文件。');
  }
}

// Generate the canonical dual-modality pack only. Never put the private
// manifest, solution, seed, original case order or condition in the ZIP.
export async function materials(pack: Pack) {
  const entries: Entry[] = [];
  const cases = [];
  for (const { pixels, audio, ...q } of pack.cases) {
    const mirror = q.kind === 'mirror';
    const png = R0_PICTURES[mirror ? q.target : 'control'];
    const files = {
      'release.png': Uint8Array.from(atob(png), (s) => s.charCodeAt(0)),
      'signal.wav': pcm(audio, RATE),
      'question.txt': new TextEncoder().encode(prompts[q.kind].join('\n') + '\n'),
    };
    const sha256: Record<string, string> = {};
    for (const [name, bytes] of Object.entries(files)) {
      entries.push({ name: 'public/' + (mirror ? 'quiz/' : 'control/') + q.token + '/' + name, bytes });
      sha256[name] = hex(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)));
    }
    cases.push({
      ...q,
      group: mirror ? 'mirror-k' + q.params.k : 'in-phase',
      answerFrame: q.time * HZ,
      sha256,
    });
  }
  const manifest = {
    protocol,
    seed: pack.seed,
    version,
    runtime: 'browser',
    coreSha256: R0_CORE_SHA,
    frameHz: HZ,
    observation: {
      width: WIDTH,
      height: HEIGHT,
      audioHz: RATE,
      fromFrame: 0,
      endFrameExclusive: 8 * HZ,
    },
    cases,
  };
  return { manifest, publicZip: () => zip(entries) };
}

// A manifest can select a seed but cannot substitute a new answer key.
// Reconstruct the fixed R0 deck and check identity, timing and media digests.
export async function restore(fixtures: Case[], raw: unknown) {
  validate(raw);
  const input = raw as Awaited<ReturnType<typeof materials>>['manifest'];
  const mismatch = () => Error('清单与本版 R0 样例不一致。');
  if (typeof input.seed !== 'string' || input.frameHz !== HZ) throw mismatch();
  const pack = await prepare(fixtures, input.seed);
  const { manifest } = await materials(pack);
  for (const [name, value] of Object.entries(manifest.observation)) {
    if (input.observation?.[name as keyof typeof manifest.observation] !== value) throw mismatch();
  }
  for (const q of manifest.cases) {
    const item = input.cases.find((row) => row.token === q.token);
    if (
      !item ||
      item.id !== q.id ||
      item.kind !== q.kind ||
      item.target !== q.target ||
      item.direction !== q.direction ||
      Math.abs(item.x - q.x) > 1e-10 ||
      item.answerFrame !== q.answerFrame ||
      item.time !== q.time ||
      item.group !== q.group ||
      !Array.isArray(item.events) ||
      item.events.length !== q.events.length ||
      item.events.some((f, i) => f !== q.events[i]) ||
      Object.entries(q.params).some(
        ([key, value]) => item.params?.[key as keyof typeof q.params] !== value,
      ) ||
      (q.kick
        ? Object.entries(q.kick).some(
            ([key, value]) => item.kick?.[key as keyof typeof q.kick] !== value,
          )
        : item.kick !== null) ||
      Object.keys(q.sha256).some((name) => item.sha256?.[name] !== q.sha256[name])
    )
      throw mismatch();
  }
  return pack;
}
