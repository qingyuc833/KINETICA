import { useState } from 'react';
import { useText } from '../language';
import { names, partsOf, type Item, type Scene } from './model';
import { Mark } from './editor';
import { affected, reconnectAfterRemoval } from './selection';
import { WorkshopDialog } from './WorkshopDialog';

export function RemovalDialog({
  scene,
  ids,
  close,
  confirm,
}: {
  scene: Scene;
  ids: string[];
  close: () => void;
  confirm: (replacement?: Scene) => void;
}) {
  const tr = useText();
  const [keep, retain] = useState(false);
  const all = partsOf(scene),
    gone = affected(scene, ids);
  const chosen = all.filter((n) => ids.includes(n.id));
  const others = all.filter((n) => gone.has(n.id) && !ids.includes(n.id));
  const bypass = ids.length === 1 ? reconnectAfterRemoval(scene, ids[0]) : undefined;
  const name = (n: Item) => tr(names[n.kind]) + ' ' + n.id;
  const list = (items: Item[]) => (
    <div className="wk-removed">
      {items.map((n) => (
        <span key={n.id} data-removed={n.id}>
          <Mark name={n.kind} />
          {name(n)}
        </span>
      ))}
    </div>
  );
  return (
    <WorkshopDialog className="wk-removal" title={tr('删除所选部件？')} close={close}>
      <div className="wk-chosen-list">
        <b>
          {tr('已选')} · {chosen.length}
        </b>
        {list(chosen)}
      </div>
      {others.length > 0 && (
        <div className={'wk-linked-list' + (keep ? ' keep' : '')}>
          <b>
            {tr(keep ? '将保留' : '依赖这些部件，也会删除')} · {others.length}
          </b>
          {list(others)}
        </div>
      )}
      {bypass && (
        <label className="wk-keep">
          <input type="checkbox" checked={keep} onChange={(e) => retain(e.target.checked)} />
          <span>
            <strong>{tr('只拆所选部件，保留后面的连接')}</strong>
            <small>
              {bypass.direct.map(name).join(tr('、'))} {tr('改接到')} {name(bypass.parent)}
              {tr('，轨迹会改变。')}
            </small>
          </span>
        </label>
      )}
      <div className="wk-remove-actions">
        <button onClick={close}>{tr('取消')}</button>
        <button className="wk-danger" onClick={() => confirm(keep ? bypass?.scene : undefined)}>
          <Mark name="del" />
          <span>{tr('确认删除')}</span>
          <b>{keep ? 1 : gone.size}</b>
        </button>
      </div>
    </WorkshopDialog>
  );
}
