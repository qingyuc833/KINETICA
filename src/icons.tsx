import type { Kind } from './motion';

const paths = {
  book: 'M12 6Q7 3 2 5v14q5-2 10 1 5-3 10-1V5Q17 3 12 6v14M5 9q2-.5 4 .5M15 9.5q2-1 4-.5',
  eye: 'M2 12Q12 -2 22 12Q12 26 2 12ZM15 12a3 3 0 1 1-6 0a3 3 0 0 1 6 0',
  shuffle: 'M3 6h2c6 0 7 12 13 12h3m-3-3 3 3-3 3M3 18h2c2 0 3-1 5-4m4-5q2-3 4-3h3m-3-3 3 3-3 3',
  globe: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2c-6 4-6 16 0 20 6-4 6-16 0-20Z',
  wave: 'M2 12h3l3-8 5 16 3-12 3 4h3',
  linkage:
    'M6 16 10 8m4 0 4 8M4 20h16M12 3a2.5 2.5 0 1 0 .01 0M5 15.5a2 2 0 1 0 .01 0M19 15.5a2 2 0 1 0 .01 0',
  headphones: 'M3 14v-2a9 9 0 0 1 18 0v2M3 13h4v7H5a2 2 0 0 1-2-2zm18 0h-4v7h2a2 2 0 0 0 2-2z',
  help: 'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0 M9 9a3 3 0 1 1 5 2.25c-1.2 1-2 1.1-2 3M12 17h.01',
  open: 'M3 8V5h7l2 2h9v3M2 10h20l-2 9H4Z',
  save: 'M12 2v13m-5-5 5 5 5-5M3 15v5h18v-5',
  play: 'M6 4l13 8-13 8Z',
  pause: 'M6.5 4H10v16H6.5zM14 4h3.5v16H14z',
  back: 'M5 5v14M19 5 8 12l11 7Z',
  on: 'M3 9h4l5-4v14l-5-4H3zM15.5 8q4 4 0 8m3-11q7 7 0 14',
  off: 'M3 9h4l5-4v14l-5-4H3zM16 10l5 5m0-5-5 5',
  undo: 'M9 4 3 10l6 6M3 10h11a6 6 0 0 1 6 6v3',
  reset: 'M4 4v6h6M4 10a8.5 8.5 0 1 1 .7 6',
  compare: 'M9 4H3v16h6M15 4h6v16h-6M12 2v20',
  spark: 'M10 2c0 6 3.5 10 9 10-5.5 0-9 4-9 10 0-6-3-10-9-10 6 0 9-4 9-10zM19 2v5M16.5 4.5h5',
  close: 'M5 5l14 14M19 5 5 19',
  expand: 'M3 9V3h6M15 3h6v6M21 15v6h-6M9 21H3v-6',
  shrink: 'M3 9h6V3M15 3v6h6M21 15h-6v6M9 21v-6H3',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  check: 'M4 12l6 6 10-12',
};
export function Icon({ id }: { id: keyof typeof paths }) {
  return (
    <svg
      aria-hidden="true"
      width="19"
      height="19"
      viewBox="0 0 24 24"
      fill={['play', 'pause', 'back'].includes(id) ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth={id === 'pause' ? 0 : 1.65}
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d={paths[id]} />
    </svg>
  );
}
export function Logo() {
  return (
    <svg aria-hidden="true" viewBox="-25 -25 50 50" width="40" height="40">
      {Array.from({ length: 14 }, (_, i) => (
        <path
          key={i}
          d="M0 -24Q-17 -9 -2 0Q-10 -11 0 -24"
          transform={'rotate(' + (i * 360) / 14 + ')'}
          fill="currentColor"
        />
      ))}
    </svg>
  );
}
export function Sketch({ kind }: { kind: Kind }) {
  return (
    <svg width="60" height="38" viewBox="0 0 64 42" fill="none" stroke="currentColor" strokeWidth="1.35">
      {kind === 'linkage' ? (
        <>
          <path d="M12 33 7 17 43 6 53 33M9 33h47" strokeWidth="1.8" />
          {[
            [12, 33],
            [7, 17],
            [43, 6],
            [53, 33],
          ].map(([x, y]) => (
            <circle key={x} cx={x} cy={y} r={3} fill="var(--surface)" />
          ))}
          <path d="M7 36h10m31 0h10" />
        </>
      ) : (
        <>
          {(kind === 'inside'
            ? [
                [32, 21, 18],
                [38, 15, 9],
              ]
            : [
                [23, 24, 14],
                [43, 12, 9],
              ]
          ).map(([x, y, r], i) => (
            <g key={x}>
              <circle cx={x} cy={y} r={r} />
              <circle cx={x} cy={y} r={i ? 2.5 : 2} fill="currentColor" />
              <circle cx={x} cy={y} r={r - 2.2} strokeDasharray="1.4 1.8" strokeWidth="2.2" />
            </g>
          ))}
          <path d={kind === 'inside' ? 'M32 21 38 15 42 17' : 'M23 24 43 12 47 14'} />
        </>
      )}
    </svg>
  );
}
