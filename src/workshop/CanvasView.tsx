import { useEffect, useId, useRef, useState } from 'react';
import { useText } from '../language';
import { Mark } from './editor';

type Props = {
  zoom: number;
  onZoom: (value: number) => void;
  fit?: () => void;
  editing?: {
    grid: boolean;
    snap: boolean;
    dots: (value: boolean) => void;
    magnet: (value: boolean) => void;
  };
};

export function CanvasView({ zoom, onZoom, fit, editing }: Props) {
  const tr = useText();
  const [open, setOpen] = useState(false);
  const id = useId();
  const control = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const percent = Math.round(zoom * 100) + '%';

  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  useEffect(() => {
    if (!open) return;
    function outside(e: Event) {
      if (control.current?.contains(e.target as Node)) return;
      // A tap on the drawing should dismiss the panel without placing a part.
      if (e.type === 'pointerdown' && e.target === document.getElementById('drawing'))
        e.stopPropagation();
      setOpen(false);
    }
    function onKey(e: KeyboardEvent) {
      // Keep tool, playback and editing shortcuts from reaching the window listener.
      e.stopPropagation();
      if (e.key === 'Escape') {
        e.preventDefault();
        close();
      } else if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const items = Array.from(control.current!.querySelectorAll('button'));
        const step = e.key === 'ArrowDown' ? 1 : -1;
        const index = items.indexOf(document.activeElement as HTMLButtonElement);
        items[(index + step + items.length) % items.length].focus();
      } else if ((e.ctrlKey || e.metaKey) && /^[adszy]$/i.test(e.key)) {
        e.preventDefault();
      }
    }
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('focusin', outside);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('focusin', outside);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  return (
    <div ref={control}>
      <button
        ref={trigger}
        className="view-toggle"
        aria-expanded={open}
        aria-controls={open ? id : undefined}
        onKeyDown={(e) => {
          if (!open && e.key === 'ArrowDown') {
            e.preventDefault();
            e.stopPropagation();
            setOpen(true);
          }
        }}
        onClick={() => setOpen(!open)}
      >
        {tr('视图')}
        <Mark name="down" />
      </button>
      {open && (
        <div className="view-options" id={id} role="group" aria-label={tr('视图')}>
          <div className="view-scale">
            <span>{tr('缩放')}</span>
            <button
              autoFocus
              data-option="out"
              title={tr('缩小')}
              aria-label={tr('缩小')}
              onClick={() => onZoom(Math.max(0.15, zoom * 0.85))}
            >
              <Mark name="minus" />
            </button>
            <button
              className="pct"
              title={tr('还原缩放')}
              aria-label={percent + ' · ' + tr('还原缩放')}
              onClick={() => onZoom(1)}
            >
              {percent}
            </button>
            <button
              data-option="in"
              title={tr('放大')}
              aria-label={tr('放大')}
              onClick={() => onZoom(Math.min(6, zoom / 0.85))}
            >
              <Mark name="plus" />
            </button>
          </div>
          {fit && (
            <button
              title={tr('适应画布 F')}
              onClick={() => {
                fit();
                close();
              }}
            >
              <Mark name="fit" />
              {tr('适应画布')}
              <kbd>F</kbd>
            </button>
          )}
          {editing && (
            <>
              <button
                data-option="grid"
                title={tr('网格')}
                aria-pressed={editing.grid}
                onClick={() => editing.dots(!editing.grid)}
              >
                <Mark name="grid" />
                {tr('网格')}
              </button>
              <button
                data-option="snap"
                title={tr('智能吸附')}
                aria-pressed={editing.snap}
                onClick={() => editing.magnet(!editing.snap)}
              >
                <Mark name="magnet" />
                {tr('智能吸附')}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  );
}
