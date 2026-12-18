import { useLayoutEffect, useEffect, useRef, useState, type RefObject } from 'react';
import type { Scene } from './model';
import type { Box } from './solver';
import { projection, type View } from './canvas';
import { darks, hues } from './print';

type Outline = { paths: Float32Array[]; box: Box };
type Result = { sketch: number; result?: Outline; error?: string };

// Keep at most one preview in flight and one latest request. An old gesture
// must never paint over an undo, another part, or a newly loaded scene.
export function useSketch(worker: RefObject<Worker | null>, scene?: Scene) {
  const [outline, show] = useState<Result>();
  const state = useRef<{ epoch: number; pending?: Scene; busy: boolean }>({ epoch: 0, busy: false });
  const flush = () => {
    const q = state.current;
    if (q.busy || !q.pending || !worker.current) return;
    q.busy = true;
    worker.current.postMessage({ sketch: q.epoch, scene: q.pending });
    q.pending = undefined;
  };
  useEffect(() => {
    const w = worker.current!;
    const receive = ({ data }: MessageEvent<Result>) => {
      if (data.sketch === undefined) return;
      const q = state.current;
      q.busy = false;
      if (data.sketch === q.epoch) show(data);
      flush();
    };
    w.addEventListener('message', receive);
    flush();
    return () => {
      w.removeEventListener('message', receive);
      state.current.busy = false;
    };
  }, []);
  useLayoutEffect(() => {
    const q = state.current;
    q.pending = scene?.parts.length ? scene : undefined;
    if (!q.pending) {
      q.epoch++;
      show(undefined);
    } else flush();
  }, [scene]);
  return scene ? outline : undefined;
}

export function drawOutline(
  canvas: HTMLCanvasElement,
  s: Scene,
  outline: Outline,
  view: View,
  light: boolean,
) {
  const ctx = canvas.getContext('2d')!,
    { to } = projection(canvas.clientWidth, canvas.clientHeight, view);
  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineWidth = 1.7;
  for (const [i, path] of outline.paths.entries()) {
    ctx.strokeStyle = (light ? darks : hues)[s.pens[i].color];
    ctx.beginPath();
    for (let k = 0; k < path.length; k += 2) {
      const q = to({ x: path[k], y: path[k + 1] });
      ctx.lineTo(q.x, q.y);
    }
    ctx.stroke();
  }
  ctx.restore();
}
