import { useEffect, useRef, useState } from 'react';
import { useText } from '../language';

type Props = {
  label: string;
  value: number;
  lo: number;
  hi: number;
  step?: number;
  unit?: string;
  change: (x: number) => void;
  preview?: (value?: number) => void;
  turns?: boolean;
  integer?: boolean;
};

// A scrub is one edit, even if the pointer leaves the track. Text input waits
// for Enter or blur so incomplete numbers never change a saved project.
export function Field({
  label,
  value,
  lo,
  hi,
  step = 1,
  unit = '',
  change,
  preview,
  turns,
  integer = turns,
}: Props) {
  const tr = useText();
  const [edit, set] = useState<string>();
  const active = useRef(false);
  // The native range keeps emitting input until release, even after Escape.
  const abandoned = useRef(false);
  useEffect(() => {
    set(undefined);
  }, [value]);
  useEffect(
    () => () => {
      if (active.current) {
        active.current = false;
        preview?.();
      }
    },
    [],
  );
  const entered = edit === undefined ? value : Number(edit);
  const valid =
    edit === undefined ||
    (!!edit.trim() &&
      Number.isFinite(entered) &&
      entered >= lo &&
      entered <= hi &&
      (!integer || Number.isInteger(entered)));
  const v = valid ? entered : value;
  const finish = (cancel = false) => {
    if (active.current) {
      active.current = false;
      preview?.();
    }
    if (!cancel && valid && v !== value) change(v);
    set(undefined);
  };
  const progress = Math.max(0, Math.min(100, ((v - lo) / (hi - lo)) * 100));
  return (
    <>
      <div className="field">
        <span>{label}</span>
        <input
          type="range"
          aria-label={label + tr('滑杆')}
          min={lo}
          max={hi}
          step={step}
          value={v}
          style={{
            background:
              'linear-gradient(to right,#22786e ' +
              progress +
              '%,#d4d7cc ' +
              progress +
              '%) center / 100% 5px no-repeat',
          }}
          onPointerDown={(e) => {
            if (e.button !== 0 || !e.isPrimary) return;
            abandoned.current = false;
            active.current = true;
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onChange={(e) => {
            if (abandoned.current) return;
            if (active.current) {
              set(e.target.value);
              preview?.(+e.target.value);
            } else change(+e.target.value);
          }}
          onPointerUp={() => {
            if (active.current) finish();
            abandoned.current = false;
          }}
          onPointerCancel={() => {
            if (active.current) finish(true);
          }}
          onLostPointerCapture={() => {
            if (active.current) finish(true);
          }}
          onBlur={() => {
            if (active.current) finish();
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape' && active.current) {
              abandoned.current = true;
              e.stopPropagation();
              finish(true);
            } else if (!active.current) abandoned.current = false;
          }}
        />
        <span className={turns ? 'val wk-count' : 'val'}>
          {turns && (
            <button title={tr('少转一圈')} disabled={v <= lo} onClick={() => change(value - 1)}>
              −
            </button>
          )}
          <input
            type="number"
            aria-label={label}
            min={lo}
            max={hi}
            step={step}
            aria-invalid={!valid}
            value={edit ?? Number(value.toFixed(3))}
            onChange={(e) => set(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') e.currentTarget.blur();
              if (e.key === 'Escape') {
                e.stopPropagation();
                finish(true);
              }
            }}
            onBlur={() => finish()}
          />
          {unit}
          {turns && (
            <button title={tr('多转一圈')} disabled={v >= hi} onClick={() => change(value + 1)}>
              +
            </button>
          )}
        </span>
      </div>
      {!valid && (
        <span className="wk-invalid" role="alert">
          {tr(integer ? '请输入整数' : '可用范围')} {lo} – {hi} {unit}
        </span>
      )}
    </>
  );
}
