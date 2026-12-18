import { type Case } from '../challenge/engine';
import { version } from '../../package.json';
import { protocol, score, validate, type Score } from '../../research/protocol.cjs';
import { detect, extrapolate, side } from '../../research/rhythm.cjs';

export const conditions = {
  VA: '图像与声音',
  V: '仅图像',
  A: '仅声音',
  swap: '错配声音',
} as const;
export type Condition = keyof typeof conditions;
export type Question = Case & { token: string };
export type Pack = { seed: string; cases: Question[]; quiz: Question[] };
export type Answers = Record<string, { direction: Case['direction'] }>;
export type Source = 'participant' | 'rule' | 'import';
export type Run = {
  pack: Pack;
  condition: Condition;
  source: Source;
  at: string;
  answers: Record<string, unknown>;
  score: Score;
};
export const hex = (array: Uint8Array) =>
  Array.from(array, (b) => b.toString(16).padStart(2, '0')).join('');
const utf8 = new TextEncoder();
export const randomSeed = () => hex(crypto.getRandomValues(new Uint8Array(16)));

export async function prepare(fixtures: Case[], seed: string): Promise<Pack> {
  if (!seed.trim() || utf8.encode(seed).length > 256) throw Error('种子须为 1 至 256 字节。');
  if (!crypto.subtle) throw Error('请从本地 HTML 文件、localhost 或 HTTPS 打开工作台。');
  const key = await crypto.subtle.importKey(
    'raw',
    utf8.encode(seed),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const cases = await Promise.all(
    fixtures.map(async (q) => {
      const mac = await crypto.subtle.sign('HMAC', key, utf8.encode(q.id));
      return { ...q, token: hex(new Uint8Array(mac, 0, 12)) };
    }),
  );
  cases.sort((a, b) => a.token.localeCompare(b.token, 'en'));
  validate({ protocol, cases });
  return { seed, cases, quiz: cases.filter((q) => q.kind === 'mirror') };
}

// Remove unavailable observations before rendering. A mismatch pairs the same
// initial pose with the other spring's recording, leaving the true key intact.
export function stimulus(pack: Pack, q: Question, condition: Condition) {
  const sound =
    condition === 'swap'
      ? pack.quiz.find((other) => other.target === q.target && other.params.k !== q.params.k)!
      : q;
  return {
    image: condition === 'A' ? undefined : { pixels: q.pixels, target: q.target },
    audio: condition === 'V' ? undefined : sound.audio,
  };
}
export function grade(pack: Pack, condition: Condition, source: Source, raw: unknown): Run {
  const result = score({ protocol, cases: pack.cases }, raw);
  return {
    pack,
    condition,
    source,
    at: new Date().toISOString(),
    answers: raw as Record<string, unknown>,
    score: result,
  };
}
export function baseline(pack: Pack, condition: 'VA' | 'swap') {
  const answers: Answers = {};
  for (const q of pack.quiz) {
    const { image, audio } = stimulus(pack, q, condition);
    answers[q.token] = extrapolate(side(image!.pixels), detect(audio!));
  }
  return grade(pack, condition, 'rule', answers);
}

export function report(runs: Run[]) {
  return {
    protocol,
    version,
    runs: runs.map(({ at, source, condition, pack, answers, score }) => ({
      at,
      source,
      condition,
      seed: pack.seed,
      answers,
      score,
      key: pack.quiz.map(({ token, direction, x, time }) => ({ token, direction, x, time })),
    })),
  };
}
