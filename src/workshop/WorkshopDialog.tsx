import { useId, useLayoutEffect, useRef, type ReactNode } from 'react';
import { Icon } from '../icons';
import { useText } from '../language';

// Native modal focus containment also keeps canvas shortcuts and background
// clicks out of the small-screen editor while a decision is in progress.
export function WorkshopDialog({
  className,
  title,
  note,
  close,
  children,
}: {
  className: string;
  title: string;
  note?: string;
  close: () => void;
  children: ReactNode;
}) {
  const tr = useText(),
    ref = useRef<HTMLDialogElement>(null),
    id = useId();
  useLayoutEffect(() => {
    const el = ref.current!;
    el.showModal();
    return () => el.close();
  }, []);
  return (
    <dialog
      ref={ref}
      aria-labelledby={id}
      className={'wk-dialog ' + className}
      onKeyDown={(e) => e.stopPropagation()}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
      onPointerDown={(e) => {
        if (e.target !== e.currentTarget) return;
        const b = e.currentTarget.getBoundingClientRect();
        if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom)
          close();
      }}
    >
      <h2 id={id}>
        {title}
        {note && <small>{note}</small>}
        <button onClick={close} title={tr('关闭')}>
          <Icon id="close" />
        </button>
      </h2>
      {children}
    </dialog>
  );
}
