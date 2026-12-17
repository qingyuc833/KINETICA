import { run } from './ensemble';
import { print, monogram } from './print';
import { KMusic } from '../music';
import { validate } from './model';
self.onmessage = (e) => {
  const { seq, scene, score } = e.data;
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
