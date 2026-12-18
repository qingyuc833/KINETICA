import { run } from './ensemble';
import { print, monogram } from './print';
import { KMusic } from '../music';
import { validate, type Scene } from './model';
import { compile, position, emptyBox, enclose } from './solver';

// A temporary outline only. Scientific samples, the score, and final art
// still come exclusively from run() when the gesture is committed.
function outline(s: Scene) {
  const solve = compile(s);
  const count = 1024;
  const paths = s.pens.map(() => new Float32Array((count + 1) * 2));
  const box = emptyBox();
  for (let i = 0; i <= count; i++) {
    const at = solve((16 * i) / count);
    for (const n of s.parts) {
      const q = at[n.id];
      enclose(box, q.tip);
      enclose(box, q.base, n.kind === 'gear' ? 0.8 * n.teeth : 0);
    }
    for (const [j, p] of s.pens.entries()) {
      const q = position(at, p);
      enclose(box, q);
      paths[j][i * 2] = q.x;
      paths[j][i * 2 + 1] = q.y;
    }
  }
  return { paths, box };
}
self.onmessage = (e) => {
  const { seq, scene, score } = e.data;
  if (e.data.sketch !== undefined) {
    const { sketch } = e.data;
    try {
      const result = outline(scene);
      self.postMessage({ sketch, result }, { transfer: result.paths.map((path) => path.buffer) });
    } catch (error) {
      self.postMessage({ sketch, error: (error as Error).message });
    }
    return;
  }
  try {
    if (score) {
      const pcm = KMusic.render(score);
      self.postMessage({ seq, pcm }, { transfer: [pcm.left.buffer, pcm.right.buffer] });
    } else {
      const result = run(validate(scene));
      const art = result.tracks.length ? print(result, scene.settings.style, false) : '';
      const seal = result.tracks.length ? monogram(result, false) : '';
      self.postMessage({ seq, result, art, seal });
    }
  } catch (error) {
    self.postMessage({ seq, audioError: !!score, error: (error as Error).message });
  }
};
