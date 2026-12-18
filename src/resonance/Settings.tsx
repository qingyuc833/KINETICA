import { useState } from 'react';
import { useText } from '../language';
import { Icon } from '../icons';
import type { Params } from './physics';
import type { Session } from './session';

const rounded = (v: number) => +v.toFixed(5);

function Knob({
  label,
  unit,
  value,
  min,
  max,
  step,
  commit,
}: {
  label: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  step: number;
  commit: (v: number) => void;
}) {
  const [local, update] = useState<number>();
  const val = local ?? value;
  const finish = (v: number) => {
    update(undefined);
    if (v !== value) commit(v);
  };
  return (
    <div className="rn-knob">
      <label>
        {label}{' '}
        <span>
          {+val.toFixed(5)} <small>{unit}</small>
        </span>
      </label>
      <input
        type="range"
        aria-label={label}
        aria-valuetext={val + ' ' + unit}
        disabled={min >= max}
        onPointerDown={(e) => e.currentTarget.setPointerCapture(e.pointerId)}
        min={min}
        max={max}
        step={step}
        value={val}
        style={{
          backgroundImage:
            'linear-gradient(90deg,#18766d ' + ((val - min) * 100) / (max - min || 1) + '%, #d4d9d0 0)',
        }}
        onChange={(e) => update(+e.target.value)}
        onPointerUp={(e) => finish(+e.currentTarget.value)}
        onPointerCancel={() => update(undefined)}
        onKeyUp={(e) => finish(+e.currentTarget.value)}
        onBlur={(e) => {
          if (local !== undefined) finish(+e.currentTarget.value);
        }}
      />
    </div>
  );
}

type Props = {
  session: Session;
  tune: (key: keyof Params, v: number) => void;
  offset: (value: number) => void;
};

export function Settings({ session: s, tune, offset }: Props) {
  const tr = useText(),
    p = s.params,
    rig = p.rig,
    twins = rig === 'twins';
  const knob = (
    key: Exclude<keyof Params, 'rig'>,
    name: string,
    unit: string,
    min: number,
    max: number,
    step: number,
  ) => (
    <Knob
      key={rig + key}
      label={name}
      value={p[key]}
      unit={unit}
      min={min}
      max={max}
      step={step}
      commit={(v) => tune(key, v)}
    />
  );
  return (
    <>
      <section className="rn-block rn-variable">
        <div className="rn-line">
          <b>{twins ? tr('调节弹簧') : tr('改变初角差')}</b>
        </div>
        <p>
          {twins
            ? tr('拖到 0 就能断开弹簧。拉高数值，看看两球传递能量的节奏怎么变。')
            : tr('只改变 B 组第二根杆的起始角度。试试把差距从 0.01° 放大到 1°。')}
        </p>
        {twins ? (
          knob('k', tr('弹簧刚度'), 'N/m', 0, 50, 0.1)
        ) : (
          <div className="rn-steps">
            {[0.001, 0.01, 0.1, 1, 5].map((v) => (
              <button key={v} aria-pressed={s.delta === v} onClick={() => offset(v)}>
                +{v}°
              </button>
            ))}
          </div>
        )}
      </section>
      <div className="rn-settings">
        <details className="rn-release">
          <summary>
            {tr('初角与阻尼')}
            <span>
              {+p.a1.toFixed(2)}° / {+p.a2.toFixed(2)}°
            </span>
            <Icon id="arrow" />
          </summary>
          {knob('a1', twins ? tr('左摆初角') : tr('第一杆初角'), '°', -180, 180, 1)}
          {knob('a2', twins ? tr('右摆初角') : tr('第二杆初角'), '°', -180, 180, 1)}
          {knob('damping', tr('阻尼率'), 's⁻¹', 0, 2, 0.01)}
          <p>{tr('初角决定从哪里松手。阻尼越大，摆动衰减得越快。')}</p>
        </details>
        <details>
          <summary>
            {tr('杆长、质量与重力')}
            <Icon id="arrow" />
          </summary>
          {twins && knob('gap', tr('轴距'), 'm', rounded(p.l1 + p.l2 + 0.02), 4, 0.01)}
          {knob(
            'l1',
            twins ? tr('左杆长') : tr('第一杆长'),
            'm',
            0.25,
            twins ? Math.min(1.5, rounded(p.gap - p.l2 - 0.02)) : 1.5,
            0.01,
          )}
          {knob(
            'l2',
            twins ? tr('右杆长') : tr('第二杆长'),
            'm',
            0.25,
            twins ? Math.min(1.5, rounded(p.gap - p.l1 - 0.02)) : 1.5,
            0.01,
          )}
          {knob('m1', twins ? tr('左球质量') : tr('第一球质量'), 'kg', 0.25, 3, 0.05)}
          {knob('m2', twins ? tr('右球质量') : tr('第二球质量'), 'kg', 0.25, 3, 0.05)}
          {knob('g', tr('重力加速度'), 'm/s²', 0, 20, 0.01)}
        </details>
      </div>
    </>
  );
}
