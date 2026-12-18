export function side(rows: Uint8Array, filterBytes?: number): number;
export function detect(samples: Int16Array): number[];
export function extrapolate(sign: number, frames: number[]): { direction: 'left' | 'right' };
