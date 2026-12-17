import { trial } from './session';
import { render } from './sound';
self.onmessage = ({ data: { seq, project, notes } }) => {
  try {
    if (project) {
      self.postMessage({ seq, result: trial(project) });
      return;
    }
    const pcm = render(notes);
    self.postMessage({ seq, pcm }, { transfer: [pcm.left.buffer, pcm.right.buffer] });
  } catch (e) {
    self.postMessage({ seq, audio: !!notes, error: (e as Error).message });
  }
};
