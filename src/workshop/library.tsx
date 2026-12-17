import { useText, useLanguage, useProjectName } from '../language';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import type { Study } from './ensemble';
import { type Log, type Scene, replay, styles } from './model';
import { fit, hues } from './print';
import { Icon } from '../icons';

type Outline = { color: number; points: string }[];
type Saved = {
  id: string;
  kind: 'draft' | 'snapshot';
  name: string;
  saved: number;
  history: string;
  outline?: Outline;
};
type Row = Saved & { scene?: Scene; steps?: number };
type Backend = 'indexed' | 'local' | 'none';
const bucket = 'works';
const fallback = '浏览器仅允许备用存储，空间有限。重要作品请导出工程。';
const uncovered = '本地存储不可用或空间已满，请立即导出工程或操作记录。';
const id = () =>
  Array.from(crypto.getRandomValues(new Uint32Array(4)), (n) => n.toString(16).padStart(8, '0')).join(
    '',
  );
const now = () => Math.round(performance.timeOrigin + performance.now());
const summary = (r: Study): Outline => {
  const { cx, cy, size } = fit(r.ink);
  return r.tracks.map((t, i) => {
    const points: string[] = [];
    const step = Math.max(1, Math.floor((t.raw.length - 1) / 480));
    for (let j = 0; j < t.raw.length; j += step) {
      const p = t.raw[j];
      points.push(
        Math.round(128 + ((p.x - cx) * 218) / size) + ',' + Math.round(128 - ((p.y - cy) * 218) / size),
      );
    }
    return { color: r.scene.pens[i].color, points: points.join(' ') };
  });
};
function unpack(entry: Saved) {
  if (
    typeof entry.history !== 'string' ||
    entry.history.length > 262144 ||
    new TextEncoder().encode(entry.history).length > 262144
  )
    throw Error('历史超出大小限制。');
  const log: Log = JSON.parse(entry.history);
  return { log, scene: replay(log) };
}
function valid(v: Saved) {
  return (
    v &&
    typeof v.id === 'string' &&
    /^[a-f0-9]{32}$/.test(v.id) &&
    (v.kind === 'draft' || v.kind === 'snapshot') &&
    typeof v.name === 'string' &&
    Number.isFinite(v.saved) &&
    Math.abs(v.saved) < 8e15
  );
}
function connect(name: string) {
  return new Promise<IDBDatabase | null>((resolve) => {
    let expired = false;
    const fail = () => {
      expired = true;
      clearTimeout(timer);
      resolve(null);
    };
    const timer = window.setTimeout(fail, 2500);
    try {
      const request = indexedDB.open(name, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(bucket, { keyPath: 'id' });
      request.onblocked = request.onerror = fail;
      request.onsuccess = () => {
        clearTimeout(timer);
        const db = request.result;
        if (expired) {
          db.close();
          return;
        }
        db.onversionchange = () => db.close();
        resolve(db);
      };
    } catch {
      fail();
    }
  });
}
// A request can succeed while its transaction later aborts (e.g. quota).
// Only acknowledge the new state when the entire transaction has committed.
function exchange<T>(
  db: IDBDatabase,
  mode: IDBTransactionMode,
  request: (store: IDBObjectStore) => IDBRequest<T>,
) {
  return new Promise<T>((resolve, reject) => {
    const tx = db.transaction(bucket, mode);
    tx.onabort = () => reject(tx.error);
    const q = request(tx.objectStore(bucket));
    tx.oncomplete = () => resolve(q.result);
  });
}
class Repository {
  // file: URLs may share an origin. Scope records to the project directory,
  // so workshop.html and index.html agree while separate folders stay distinct.
  readonly namespace = 'kinetica.v07@' + new URL('.', location.href).pathname + '|';
  private connection?: Promise<IDBDatabase | null>;
  private db() {
    return (this.connection ??= connect(this.namespace));
  }
  async list() {
    const entries = new Map<string, Saved>();
    const insert = (v: Saved) => {
      if (valid(v) && (entries.get(v.id)?.saved ?? -Infinity) <= v.saved) entries.set(v.id, v);
    };
    let backend: Backend = 'none',
      broken = false;
    const db = await this.db();
    if (db)
      try {
        const records: Saved[] = await exchange(db, 'readonly', (s) => s.getAll());
        for (const row of records) insert(row);
        backend = 'indexed';
      } catch {
        broken = true;
      }
    try {
      const local = window.localStorage;
      if (backend === 'none') backend = 'local';
      for (let i = 0; i < local.length; i++) {
        const key = local.key(i);
        if (!key?.startsWith(this.namespace)) continue;
        try {
          const data = JSON.parse(local.getItem(key)!);
          if (valid(data) && data.id === key.slice(this.namespace.length)) insert(data);
          else broken = true;
        } catch {
          broken = true;
        }
      }
    } catch {}
    return { backend, broken, entries: [...entries.values()].sort((a, b) => b.saved - a.saved) };
  }
  async save(entry: Saved): Promise<Backend> {
    const key = this.namespace + entry.id;
    const journal = JSON.stringify(entry);
    // This write is intentionally synchronous. Reloading immediately after a
    // committed edit must not depend on IndexedDB finishing before pagehide.
    let durable = false;
    try {
      localStorage.setItem(key, journal);
      durable = true;
    } catch {}
    const db = await this.db();
    if (db)
      try {
        await exchange(db, 'readwrite', (s) => s.put(entry));
        try {
          // A later edit may already have its own recovery copy in this slot.
          if (localStorage.getItem(key) === journal) localStorage.removeItem(key);
        } catch {}
        return 'indexed';
      } catch {}
    return durable ? 'local' : 'none';
  }
  async remove(entry: Saved) {
    const key = this.namespace + entry.id;
    const db = await this.db();
    if (db) {
      // An active tab may still be editing this draft. A stale list must
      // never erase a more recent edit made between rendering and confirmation.
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction(bucket, 'readwrite');
        const set = tx.objectStore(bucket),
          q = set.get(entry.id);
        tx.onabort = () => reject(tx.error);
        tx.oncomplete = () => resolve();
        q.onsuccess = () => {
          if (q.result?.saved > entry.saved) {
            tx.abort();
            return;
          }
          set.delete(entry.id);
        };
      });
    }
    let local: Storage;
    try {
      local = window.localStorage;
    } catch {
      if (!db) throw Error();
      return;
    }
    const raw = local.getItem(key);
    if (raw) {
      if (JSON.parse(raw).saved > entry.saved) throw Error();
      local.removeItem(key);
    } else if (!db) throw Error();
  }
}

type Status = { status: string; detail: string; warning: boolean };
const state = (status: string, detail: string, warning = false): Status => ({ status, detail, warning });
function savedStatus(backend: Backend, restored = false): Status {
  if (backend === 'none') return state('请导出保存', uncovered, true);
  if (backend === 'local') return state(restored ? '恢复自备用存储' : '备用存储', fallback, true);
  return state(restored ? '已恢复草稿' : '已自动保存', '保存在当前浏览器。重要作品请另行导出。');
}
export function useLibrary(log: Log, restore: (l: Log) => void, study?: Study) {
  const [repo] = useState(() => new Repository());
  const [visible, show] = useState(false);
  const [notice, notify] = useState(state('读取草稿…', '正在检查本地作品库。'));
  const prior = useRef(log);
  const draft = useRef<Saved | undefined>(undefined);
  const branch = useRef('');
  const initial = useRef(true);
  const restoreCurrent = useRef(restore);
  useLayoutEffect(() => {
    restoreCurrent.current = restore;
  });
  function open() {
    initial.current = false;
    show(true);
  }
  function load(next: Log) {
    // Fork on an explicit restore. Keep the previously edited draft accessible.
    branch.current = '';
    restoreCurrent.current(next);
    show(false);
  }
  useEffect(() => {
    let active = true;
    const changed = () => {
      initial.current = false;
    };
    const stop = () => {
      window.removeEventListener('pointerdown', changed, true);
      window.removeEventListener('keydown', changed, true);
    };
    window.addEventListener('pointerdown', changed, true);
    window.addEventListener('keydown', changed, true);
    void repo.list().then(({ entries, backend, broken }) => {
      stop();
      if (!active || draft.current) return;
      if (initial.current) {
        for (const entry of entries) {
          if (entry.kind !== 'draft') continue;
          let next: Log;
          try {
            next = unpack(entry).log;
          } catch {
            broken = true;
            continue;
          }
          // Never write the demo over the recovered record on initial mount.
          prior.current = next;
          restoreCurrent.current(next);
          notify(
            broken
              ? state('已跳过异常记录', '部分存档不可用，已打开最近的有效草稿。', true)
              : savedStatus(backend, true),
          );
          return;
        }
      }
      if (broken) notify(state('存档读取异常', '有记录未能读取，请到作品库核对。', true));
      else if (backend === 'indexed') notify(state('自动保存已开启', '将保留当前标签页的修改。'));
      else notify(savedStatus(backend));
    });
    return () => {
      active = false;
      stop();
    };
  }, [repo]);

  useLayoutEffect(() => {
    if (prior.current === log) return;
    prior.current = log;
    initial.current = false;
    if (!branch.current) branch.current = id();
    const row: Saved = {
      id: branch.current,
      kind: 'draft',
      name: '',
      history: JSON.stringify(log),
      saved: Math.max(now(), (draft.current?.saved ?? 0) + 1),
    };
    draft.current = row;
    notify(state('保存中…', '正在保存草稿。'));
    void repo.save(row).then((backend) => {
      if (draft.current === row) notify(savedStatus(backend));
    });
  }, [log, repo]);
  useEffect(() => {
    const row = draft.current;
    if (!row || row.outline || !study?.tracks.length) return;
    if (JSON.stringify(study.scene) !== JSON.stringify(replay(log))) return;
    const withArt = { ...row, outline: summary(study) };
    draft.current = withArt;
    void repo.save(withArt).then((backend) => {
      if (draft.current === withArt) notify(savedStatus(backend));
    });
  }, [study, log, repo]);

  return {
    ...notice,
    visible,
    open,
    close: () => show(false),
    repo,
    log,
    study,
    load,
    current: draft.current?.id,
  };
}
type Controller = ReturnType<typeof useLibrary>;
function Thumbnail({ outline }: { outline?: Outline }) {
  const lines = Array.isArray(outline)
    ? outline
        .slice(0, 5)
        .filter(
          (v) =>
            v &&
            Number.isInteger(v.color) &&
            hues[v.color] &&
            typeof v.points === 'string' &&
            v.points.length <= 8000 &&
            /^[0-9 ,]+$/.test(v.points),
        )
    : [];
  return (
    <svg className="kl-thumb" viewBox="0 0 256 256" aria-hidden="true">
      {lines.length ? (
        lines.map((line, i) => (
          <polyline
            key={i}
            points={line.points}
            fill="none"
            stroke={hues[line.color]}
            strokeWidth="2.6"
            strokeLinecap="round"
            strokeLinejoin="round"
            opacity=".9"
          />
        ))
      ) : (
        <g fill="none" strokeWidth="4">
          <circle cx="122" cy="134" r="74" stroke="#547c81" strokeDasharray="6 9" />
          <path d="M122 134 175 82 198 145" stroke="#ecc58d" strokeWidth="8" />
          <circle cx="122" cy="134" r="13" fill="#11242d" stroke="#ecc58d" />
          <circle cx="175" cy="82" r="9" fill="#11242d" stroke="#ecc58d" />
          <circle cx="198" cy="145" r="10" fill="#63d1c9" />
        </g>
      )}
    </svg>
  );
}
function Collection({ library: l }: { library: Controller }) {
  const tr = useText();
  const { language } = useLanguage();
  const projectName = useProjectName();

  const dialog = useRef<HTMLDialogElement>(null);
  const scene = useMemo(() => replay(l.log), [l.log]);
  const [name, label] = useState(projectName(scene.title));
  const [rows, list] = useState<Row[]>([]);
  const [message, say] = useState('');
  const [busy, lock] = useState(false);
  const [ready, loaded] = useState(false);
  const [selected, choose] = useState<Saved['kind']>('snapshot');
  const [confirm, ask] = useState('');
  const [inspect, inspectId] = useState('');
  const generation = useRef(0);
  const repo = l.repo;
  const update = async () => {
    const version = ++generation.current;
    const { entries, broken } = await repo.list();
    if (generation.current !== version) return;
    const records: Row[] = entries.map((v) => {
      try {
        const { scene, log } = unpack(v);
        return { ...v, scene, steps: log.actions.length };
      } catch {
        return v;
      }
    });
    if (broken) say(tr('有记录未能读取，已保留原数据。'));
    list(records);
    loaded(true);
  };
  useEffect(() => {
    const node = dialog.current!;
    node.showModal();
    const refresh = () => void update();
    refresh();
    window.addEventListener('focus', refresh);
    return () => {
      generation.current++;
      node.close();
      window.removeEventListener('focus', refresh);
    };
  }, [repo]);
  async function snapshot(source?: Row) {
    const tag = source
      ? (source.name || (source.scene && projectName(source.scene.title)) || tr('作品')).slice(
          0,
          36 - tr(' 副本').length,
        ) + tr(' 副本')
      : name.trim();
    if (!tag || busy) return;
    lock(true);
    ask('');
    const entry: Saved = {
      id: id(),
      kind: 'snapshot',
      name: tag,
      saved: now(),
      history: source?.history ?? JSON.stringify(l.log),
      outline: source ? source.outline : l.study?.tracks.length ? summary(l.study) : undefined,
    };
    try {
      const result = await repo.save(entry);
      if (result === 'none') {
        say(tr(uncovered));
        return;
      }
      await update();
      choose('snapshot');
      inspectId('');
      say(tr('已保存「') + tag + tr('」。') + (result === 'local' ? tr(fallback) : ''));
    } catch {
      say(tr(uncovered));
    } finally {
      lock(false);
    }
  }
  async function remove(v: Row) {
    if (busy) return;
    lock(true);
    ask('');
    try {
      await repo.remove(v);
      say(
        tr('已删除「') + (v.name || (v.scene && projectName(v.scene.title)) || tr('草稿')) + tr('」。'),
      );
    } catch {
      say(tr('记录已变化或暂时无法删除，请刷新列表后重试。'));
    } finally {
      await update();
      lock(false);
    }
  }
  const onClose = () => {
    if (confirm) ask('');
    else if (inspect) inspectId('');
    else l.close();
  };
  const shown = rows.filter((x) => x.kind === selected);
  return (
    <dialog
      ref={dialog}
      className="kl-dialog"
      aria-labelledby="kl-heading"
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onClick={(e) => {
        if (e.target === dialog.current) onClose();
      }}
    >
      <div className="kl-page">
        <div className="kl-head">
          <h2 id="kl-heading">{tr('本地作品库')}</h2>
          <button title={tr('关闭作品库')} aria-label={tr('关闭作品库')} onClick={l.close}>
            <Icon id="close" />
          </button>
        </div>
        <form
          className="kl-save"
          onSubmit={(e) => {
            e.preventDefault();
            void snapshot();
          }}
        >
          <label htmlFor="kl-name">{tr('版本名')}</label>
          <input
            id="kl-name"
            value={name}
            maxLength={36}
            placeholder={tr('给当前版本起名')}
            onChange={(e) => label(e.target.value)}
          />
          <button className="primary" disabled={busy || !name.trim()} type="submit">
            {tr('保存快照')}
          </button>
        </form>
        <div className="kl-tabs">
          {(['snapshot', 'draft'] as const).map((k) => (
            <button
              key={k}
              aria-pressed={selected === k}
              onClick={() => {
                ask('');
                inspectId('');
                choose(k);
                say('');
              }}
            >
              {k === 'snapshot' ? tr('我的快照') : tr('自动草稿')}
              <span>{rows.filter((x) => x.kind === k).length}</span>
            </button>
          ))}
          <button
            title={tr('刷新作品列表')}
            aria-label={tr('刷新作品列表')}
            onClick={() => void update()}
          >
            <Icon id="reset" />
          </button>
        </div>
        <div className="kl-feedback" role="status">
          {message ||
            (l.warning
              ? tr(l.detail)
              : selected === 'snapshot'
                ? tr('快照保留工程与已执行的操作。打开快照后可继续编辑。')
                : tr('每个编辑页独立保存。打开草稿会保留原有记录。'))}
        </div>
        <div className="kl-body">
          {shown.map((v) => {
            const active = l.current === v.id;
            const title = v.name || (v.scene && projectName(v.scene.title)) || tr('异常记录');
            const detail = inspect === v.id;
            return (
              <div className="kl-card" key={v.id} data-record={v.kind}>
                <button
                  className="kl-look"
                  title={tr('查看「') + title + tr('」')}
                  disabled={!v.scene}
                  aria-expanded={detail}
                  onClick={() => {
                    ask('');
                    inspectId(detail ? '' : v.id);
                  }}
                >
                  <Thumbnail outline={v.outline} />
                </button>
                <div className="kl-info">
                  <strong title={title}>{title}</strong>
                  <span>
                    {new Date(v.saved).toLocaleString(language, {
                      month: '2-digit',
                      day: '2-digit',
                      year: 'numeric',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                    {active ? tr(' · 本页') : ''}
                  </span>
                  <span>
                    {v.scene
                      ? v.scene.parts.length +
                        tr(' 部件 · ') +
                        v.scene.pens.length +
                        tr(' 笔 · ') +
                        tr(styles[v.scene.settings.style])
                      : tr('无法恢复，请检查版本')}
                  </span>
                </div>
                {confirm === v.id ? (
                  <div className="kl-actions">
                    <span>{tr('删除后无法撤销')}</span>
                    <button onClick={() => ask('')}>{tr('取消')}</button>
                    <button className="kl-danger" disabled={busy} onClick={() => void remove(v)}>
                      {tr('确认删除')}
                    </button>
                  </div>
                ) : (
                  <div className="kl-actions">
                    <button
                      className="kl-enter"
                      disabled={busy || !v.scene || active}
                      onClick={() => {
                        try {
                          l.load(unpack(v).log);
                        } catch {
                          say(tr('这条记录未通过校验。'));
                        }
                      }}
                    >
                      {active ? tr('当前') : tr('打开')}
                    </button>
                    <button disabled={busy || !v.scene} onClick={() => void snapshot(v)}>
                      {tr('复制')}
                    </button>
                    <button className="kl-danger" disabled={active || busy} onClick={() => ask(v.id)}>
                      {tr('删除')}
                    </button>
                  </div>
                )}
                {detail && v.scene && (
                  <div className="kl-detail">
                    {v.outline && <Thumbnail outline={v.outline} />}
                    <div>
                      <strong>{projectName(v.scene.title)}</strong>
                      <div>
                        {tr('工程')} {v.scene.version}
                      </div>
                      <div>
                        {tr('已保留')} {v.steps} {tr('步操作')}
                      </div>
                      <div>{v.outline ? tr('显示画笔采样轨迹') : tr('此版本没有轨迹预览')}</div>
                      <button onClick={() => inspectId('')}>{tr('收起详情')}</button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
          {!shown.length && (
            <div className="kl-empty">
              <Thumbnail />
              <strong>
                {!ready ? tr('读取中…') : selected === 'draft' ? tr('还没有草稿') : tr('还没有快照')}
              </strong>
              <span>
                {selected === 'draft'
                  ? tr('修改作品后，草稿会显示在这里。')
                  : tr('将当前作品保存为快照，随时回到这一版。')}
              </span>
            </div>
          )}
        </div>
        <div className="kl-foot">
          {tr('仅存于当前浏览器。清理浏览数据可能丢失记录，重要作品请另行导出。')}
        </div>
      </div>
    </dialog>
  );
}
export function Library({ library }: { library: Controller }) {
  return library.visible ? <Collection library={library} /> : null;
}
