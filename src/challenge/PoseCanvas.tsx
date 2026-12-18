import { useLayoutEffect, useRef } from 'react';
import { WIDTH, HEIGHT } from './engine';

export function Diagram({ pixels, label }: { pixels: Uint8Array; label: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useLayoutEffect(() => {
    const ctx = ref.current!.getContext('2d')!;
    const image = ctx.createImageData(WIDTH, HEIGHT);
    let j = 0;
    for (let i = 0; i < pixels.length; i += 3) {
      image.data[j++] = pixels[i];
      image.data[j++] = pixels[i + 1];
      image.data[j++] = pixels[i + 2];
      image.data[j++] = 255;
    }
    ctx.putImageData(image, 0, 0);
  }, [pixels]);
  return <canvas width={WIDTH} height={HEIGHT} ref={ref} aria-label={label} role="img" />;
}
