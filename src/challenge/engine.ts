import { preset, simulate, type Frame, type Kick, type Params } from '../resonance/physics';
import { HZ } from '../resonance/session';
import { pose } from './diagram';

export { WIDTH, HEIGHT } from './diagram';
export const RATE = 24000;
const seconds = 8;
const cutoff = seconds * HZ;
type Bob = 1 | 2;
type Observation = { events: number[]; pixels: Uint8Array; audio: Int16Array };
export type Case = Observation & {
  id: string;
  kind: 'mirror' | 'control';
  params: Params;
  target: Bob;
  kick: Kick | null;
  time: number;
  x: number;
  direction: 'left' | 'right';
};

// R0 is bounded oscillation around q=0. An exact zero counts only if the two
// observed sides differ. Ignore release, rests, touches and unresolved endpoints.
export function crossingFrames(angles: readonly number[]): number[] {
  const events: number[] = [];
  let side = 0,
    last = 0;
  for (let i = 0; i < angles.length; i++) {
    const next = Math.sign(angles[i]);
    if (!next) continue;
    if (side && next !== side) events.push(last + 1);
    last = i;
    side = next;
  }
  return events;
}

// One identical 80 ms pulse per crossing. Keep gain independent of the trace.
const pulse = Int16Array.from({ length: RATE * 0.08 }, (_, i) => {
  const t = i / RATE;
  const phase = 2 * Math.PI * 660 * t;
  const ramp = Math.min(1, t / 0.003, (0.08 - t) / 0.012);
  const envelope = ramp * ramp * (3 - 2 * ramp) * Math.exp(-t / 0.028);
  return Math.round(13000 * envelope * (0.82 * Math.sin(phase) + 0.18 * Math.sin(2 * phase)));
});

function encode(prefix: Frame[], gap: number, target: Bob): Observation {
  const events = crossingFrames(prefix.map((f) => (target === 1 ? f.q1 : f.q2)));
  const audio = new Int16Array(seconds * RATE);
  for (const frame of events) {
    const offset = frame * (RATE / HZ);
    audio.set(pulse.subarray(0, audio.length - offset), offset);
  }
  return { events, audio, pixels: pose(prefix[0], gap, target) };
}

export function drawPose(params: Params, target: Bob, frame: Frame): Uint8Array {
  return pose(frame, params.gap, target);
}

export function observe(params: Params, target: Bob, kicks: Kick[] = []): Observation {
  return encode(simulate(params, kicks).slice(0, cutoff), params.gap, target);
}

function makeCase(id: string, params: Params, target: Bob, kick: Kick | null): Case {
  const frames = simulate(params, kick ? [kick] : []);
  const time = kick ? 9.5 : 8.5;
  const answer = frames[time * HZ];
  const x = target === 1 ? answer.x1 + params.gap / 2 : answer.x2 - params.gap / 2;
  return {
    id,
    kind: kick ? 'control' : 'mirror',
    params,
    target,
    kick,
    time,
    x,
    direction: x < 0 ? 'left' : 'right',
    ...encode(frames.slice(0, cutoff), params.gap, target),
  };
}

export function makeMirrorCases(): Case[] {
  const base = { ...preset('twins'), damping: 0.03 };
  const cases: Case[] = [];
  for (const target of [2, 1] as const) {
    const angles = target === 2 ? { a1: -45, a2: 0 } : { a1: 0, a2: 45 };
    for (const k of [1, 2.5]) {
      cases.push(makeCase('mirror-' + (cases.length + 1), { ...base, ...angles, k }, target, null));
    }
  }
  return cases;
}

export function makeCases(): Case[] {
  const controls = [0, 3.5].map((k, i) =>
    makeCase('control-' + (i + 1), { ...preset('twins'), a1: -40, a2: -40, k }, 2, {
      frame: cutoff,
      bob: 1,
      jx: 0.5,
      jy: 0,
    }),
  );
  return [...makeMirrorCases(), ...controls];
}
