import { useText } from '../language';
import { Mark } from './editor';
import { hint } from './canvas';
import { names, type Scene } from './model';
import { candidates, mounting, missingSupport } from './placement';

import { partsGuide, type PartKind as BuildTool } from './partNotes';
import { Icon } from '../icons';
const drawingGuide: Record<BuildTool, string> = {
  fixed: 'M102 18V66 M82 78H122 M88 78L102 56 116 78',
  motor: 'M54 67L141 25 M93 30A53 53 0 0 1 106 72 M100 64L106 72 112 63',
  pendulum: 'M53 23H91 M72 23L134 69 M43 91Q88 109 138 74',
  spring: 'M40 52H60L66 36 78 68 90 36 102 68 114 36 126 68 132 52H160 M154 36H174V68H154Z',
  gear: 'M73 52a28 28 0 1 1 0 .1 M129 52a28 28 0 1 1 0 .1 M101 52H72L86 35 M129 52L142 66',
  rail: 'M39 27L135 67 M49 56H179 M49 78H179 M118 56V78H152V56Z',
  joint: 'M43 74L112 24 163 74',
  socket: 'M40 74L162 29 M100 52L129 86',
  pen: 'M40 74L162 29 M100 52L106 28 122 15 132 28 117 41Z',
};
const points: Record<BuildTool, number[][]> = {
  fixed: [[102, 56]],
  motor: [
    [54, 67],
    [141, 25],
  ],
  pendulum: [
    [72, 23],
    [134, 69],
  ],
  spring: [
    [40, 52],
    [164, 52],
  ],
  gear: [
    [86, 35],
    [129, 52],
  ],
  rail: [
    [39, 27],
    [135, 67],
  ],
  joint: [
    [43, 74],
    [163, 74],
    [112, 24],
  ],
  socket: [[100, 52]],
  pen: [[100, 52]],
};
function Diagram({ tool, step }: { tool: BuildTool; step: number }) {
  return (
    <svg className="wk-scheme" viewBox="0 0 204 104" aria-hidden="true">
      <path
        d={drawingGuide[tool]}
        fill="none"
        stroke="#36776f"
        strokeWidth="3"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      {points[tool].map(([cx, cy], i) => (
        <g key={i}>
          {step === i && (
            <circle cx={cx} cy={cy} r="17" fill="#ffbd5955" stroke="#c28028" strokeDasharray="3 4" />
          )}
          <circle
            cx={cx}
            cy={cy}
            r="10"
            stroke="#26685e"
            strokeWidth="1.4"
            fill={i === step ? '#ffcf82' : i < step ? '#16665d' : '#fffdf6'}
          />
          <text
            x={cx}
            y={cy + 4.5}
            textAnchor="middle"
            fill={i < step ? 'white' : '#153736'}
            fontWeight="600"
            fontSize="13"
          >
            {i < step ? '✓' : i + 1}
          </text>
        </g>
      ))}
    </svg>
  );
}

type Props = {
  scene: Scene;
  tool: BuildTool;
  explain: (kind: BuildTool) => void;
  ids: string[];
  anchor: (id: string) => void;
  mount: (id: string, u: number) => void;
  addArm: (kind: 'motor' | 'pendulum' | 'spring', id?: string) => void;
  back: () => void;
  cancel: () => void;
  prepare: () => void;
};

export function Builder({
  scene,
  tool,
  ids,
  anchor,
  mount,
  addArm,
  back,
  cancel,
  prepare,
  explain,
}: Props) {
  const tr = useText(),
    step = ids.length;
  const choices = candidates(scene, tool, ids);
  const easy = tool === 'motor' || tool === 'pendulum' || tool === 'spring';
  const missing = missingSupport(scene, tool, ids);
  return (
    <section className="wk-build">
      <h2>
        <Mark name={tool} />
        {tr(names[tool])}
        <span className="grow" />
        <button onClick={cancel}>{tr('取消')}</button>
      </h2>
      <Diagram tool={tool} step={step} />
      <div className="wk-job">
        <p>{tr(partsGuide[tool].role)}</p>
        <button className="wk-see" onClick={() => explain(tool)}>
          <Icon id="play" />
          {tr('看演示')}
        </button>
      </div>
      <ol>
        {hint[tool].map((instruction, i) => (
          <li key={i} aria-current={step === i ? 'step' : undefined}>
            <i>{i < step ? '✓' : i + 1}</i>
            {i < step ? tr('已选') + ' ' + ids[i] : tr(instruction)}
            {i === step - 1 && (
              <button className="link" onClick={back}>
                {tr('重选')}
              </button>
            )}
          </li>
        ))}
      </ol>
      {easy && (
        <button className="primary" data-default={tool} onClick={() => addArm(tool, ids[0])}>
          <Mark name="plus" />
          {step ? tr('用推荐长度完成') : tr('在中心放一个') + tr(names[tool])}
        </button>
      )}
      {missing && (
        <div className="wk-missing">
          <p>
            {tr(
              tool === 'joint'
                ? '需要两个不同的轴，先加一根旋臂。'
                : tool === 'gear'
                  ? '先放一个电机来带动齿轮。'
                  : '这里还没有能连接的部件。',
            )}
          </p>
          <button className="primary" onClick={prepare}>
            {tr('先放电机')}
          </button>
        </div>
      )}
      {choices.length > 0 && (
        <>
          <div className="caption">
            {tr(mounting(tool) ? '也可以直接选安装位置' : '也可以从这里选轴')}
          </div>
          <div className="wk-anchors">
            {choices.map((n) => (
              <div key={n.id}>
                <Mark name={n.kind} />
                <span>
                  {tr(names[n.kind])} <i>{n.id}</i>
                </span>
                {mounting(tool) ? (
                  <>
                    <button data-mount={n.id} onClick={() => mount(n.id, 0.5)}>
                      {tr(n.kind === 'joint' ? '第一杆中点' : '中点')}
                    </button>
                    <button data-mount={n.id} onClick={() => mount(n.id, 1)}>
                      {tr('末端')}
                    </button>
                  </>
                ) : (
                  <button data-anchor={n.id} onClick={() => anchor(n.id)}>
                    {tr('选这里')}
                  </button>
                )}
              </div>
            ))}
          </div>
        </>
      )}
    </section>
  );
}
