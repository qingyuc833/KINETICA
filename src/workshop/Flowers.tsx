import { useMemo } from 'react';
import { useText } from '../language';
import { blank, pen, type Scene, type Item } from './model';
import { compile } from './solver';

// These pairs of turn counts are coprime. The end of the outer arm reaches
// the outermost radius once per relative revolution.
const petals = [5, 7, 11];
const turns = (n: number) => 3 - n;
function flower(count: number): Scene {
  return {
    ...blank(),
    parts: [
      { id: 'A', kind: 'fixed', x: 0, y: 0 },
      { id: 'B', kind: 'motor', at: 'A', r: 73, turns: 3, phase: 90, teeth: 30 },
      { id: 'C', kind: 'motor', at: 'B', r: 61, turns: turns(count), phase: 90, teeth: 30 },
    ],
    pens: [{ ...pen('P1', 'C'), color: count === 5 ? 1 : count === 7 ? 0 : 2 }],
  };
}

function Petal({ count }: { count: number }) {
  const path = useMemo(() => {
    const solve = compile(flower(count));
    return Array.from({ length: 481 }, (_, i) => {
      const { x, y } = solve(i / 30).C.tip;
      return (i ? 'L' : 'M') + x.toFixed(2) + ' ' + (-y).toFixed(2);
    }).join('');
  }, [count]);
  return (
    <svg aria-hidden="true" viewBox="-144 -144 288 288">
      <path d={path} fill="none" stroke="currentColor" strokeWidth={6} strokeLinejoin="round" />
    </svg>
  );
}

export function FlowerStart({ start }: { start: (scene: Scene) => void }) {
  const tr = useText();
  return (
    <div className="wk-flowers">
      {petals.map((n) => (
        <button key={n} data-flower={n} onClick={() => start(flower(n))}>
          <Petal count={n} />
          {n} {tr('瓣')}
        </button>
      ))}
    </div>
  );
}

export function FlowerControl({
  scene,
  item,
  set,
}: {
  scene: Scene;
  item: Item;
  set: (n: number) => void;
}) {
  const tr = useText();
  const [axis, first, second] = scene.parts;
  const pen = scene.pens[0];
  if (
    scene.parts.length !== 3 ||
    scene.pens.length !== 1 ||
    axis.kind !== 'fixed' ||
    first.kind !== 'motor' ||
    first.turns !== 3 ||
    second.kind !== 'motor' ||
    second.at !== first.id ||
    item.id !== second.id ||
    pen.on !== second.id ||
    pen.along !== 1 ||
    pen.offset !== 0
  )
    return null;
  const count = petals.find((n) => turns(n) === second.turns);
  return (
    <div className="wk-petals">
      <b>{tr('换个花样')}</b>
      <div>
        {petals.map((n) => (
          <button
            key={n}
            aria-pressed={second.turns === turns(n)}
            data-petals={n}
            onClick={() => set(turns(n))}
          >
            {n} {tr('瓣')}
          </button>
        ))}
      </div>
      <p aria-live="polite">
        {count ? (
          <>
            <b>
              3 + {Math.abs(second.turns)} = {count} {tr('瓣')}
            </b>{' '}
            {tr('两根旋臂反向转动。每次朝同一方向对齐，笔尖就画到一片花瓣的顶端。')}
          </>
        ) : (
          tr('试着改变第二根旋臂的圈数，看看画笔怎样绕出新图案。')
        )}
      </p>
    </div>
  );
}
