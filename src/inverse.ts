import { KWork, type Work } from './work';
import type { Gear } from './motion';

// Inverse design in the restricted family of evenly spaced gear accents.
// The numerator of the reduced ratio predicts the number of slow phases.
// It never counts as a hit without re-running the detector and composer.
export function findRhythm(work: Work, count: number, mode: 'major' | 'minor') {
  KWork.validate(work);
  if (!Number.isInteger(count) || count < 3 || count > 24 || !['major', 'minor'].includes(mode))
    throw Error('目标超出范围');
  const ref =
    work.motion.kind === 'linkage' ? { fixed: 96, wheel: 30, reach: 0.82, phase: 0 } : work.motion;
  const cost = (g: Gear) =>
    Math.abs(g.fixed - ref.fixed) / 96 +
    Math.abs(g.wheel - ref.wheel) / 36 +
    Math.abs(g.reach - ref.reach) * 0.7 +
    (g.kind !== work.motion.kind ? 0.23 : 0);
  const candidates: Gear[] = [];
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  for (let den = 1; den <= Math.min(16, count - 1); den++) {
    if (gcd(count, den) !== 1) continue;
    for (
      let f = Math.ceil(Math.max(36 / count, 12 / den, 6 / (count - den)));
      f <= Math.min(144 / count, 84 / den);
      f++
    ) {
      for (const kind of ['inside', 'outside'] as const) {
        const side = (mode === 'major') === (kind === 'inside') ? -1 : 1;
        for (const depth of [0.18, 0.09, 0.04]) {
          candidates.push({
            kind,
            fixed: count * f,
            wheel: den * f,
            reach: Math.round((1 + side * depth) * 100) / 100,
            phase: ref.phase,
          });
        }
      }
    }
  }
  candidates.sort((a, b) => cost(a) - cost(b));
  let tried = 0;
  for (const g of candidates.slice(0, 24)) {
    const recipe: Work = { ...work, motion: g, music: { ...work.music, method: 'phrase' } };
    tried++;
    const { analysis, score } = KWork.run(recipe);
    if (
      !analysis.fallback &&
      analysis.events.length === count &&
      score.mode === mode &&
      score.notes.filter((n) => n.role === 'call').length === count
    ) {
      return { recipe, tried };
    }
  }
  return null;
}
