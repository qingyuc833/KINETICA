import { useLayoutEffect, useRef, useState } from 'react';
import type { Case } from '../challenge/engine';
import { Icon } from '../icons';
import { useText } from '../language';
import {
  conditions,
  grade,
  prepare,
  randomSeed,
  type Condition,
  type Pack,
  type Run,
} from './experiment';
import { download, materials, readJSON, restore, saveJSON } from './files';

type Props = {
  fixtures: Case[];
  pack: Pack;
  change: (pack: Pack) => void;
  finish: (run: Run) => void;
  close: () => void;
};
export function PackDialog({ fixtures, pack, change, finish, close }: Props) {
  const tr = useText();
  const ref = useRef<HTMLDialogElement>(null);
  const manifest = useRef<HTMLInputElement>(null);
  const answer = useRef<HTMLInputElement>(null);
  const [seed, edit] = useState(pack.seed);
  const [condition, choose] = useState<Condition>('VA');
  const [busy, setBusy] = useState(false);
  const [message, say] = useState('');
  const [error, fail] = useState('');
  const dirty = seed !== pack.seed;
  useLayoutEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  function apply(next: Pack) {
    change(next);
    edit(next.seed);
    say('已切换题包。后续答题、导出和评分都使用这组题号。');
  }
  async function task(work: () => Promise<void>) {
    say('');
    fail('');
    setBusy(true);
    try {
      await work();
    } catch (e) {
      fail(e instanceof Error && /[\u3400-\u9fff]/.test(e.message) ? e.message : '文件处理失败。');
    } finally {
      setBusy(false);
    }
  }
  function upload(kind: 'key' | 'answer', input: HTMLInputElement) {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    void task(async () => {
      const raw = await readJSON(file);
      if (kind === 'key') apply(await restore(fixtures, raw));
      else finish(grade(pack, condition, 'import', raw));
    });
  }
  return (
    <dialog
      ref={ref}
      className="files"
      aria-labelledby="file-title"
      onCancel={(e) => {
        e.preventDefault();
        if (!busy) close();
      }}
    >
      <div className="line">
        <h2 id="file-title">{tr('题包与评分')}</h2>
        <button className="quiet" disabled={busy} aria-label={tr('关闭')} onClick={close}>
          <Icon id="close" />
        </button>
      </div>
      <fieldset disabled={busy}>
        <label htmlFor="seed">{tr('当前题包种子')}</label>
        <div className="seed">
          <input
            id="seed"
            value={seed}
            spellCheck={false}
            maxLength={256}
            onChange={(e) => {
              edit(e.target.value);
              say('');
              fail('');
            }}
          />
          {dirty ? (
            <button
              className="primary"
              data-apply=""
              onClick={() => task(async () => apply(await prepare(fixtures, seed)))}
            >
              {tr('应用')}
            </button>
          ) : (
            <button
              className="outline"
              data-random=""
              onClick={() => task(async () => apply(await prepare(fixtures, randomSeed())))}
            >
              <Icon id="reset" />
              {tr('换一组题号')}
            </button>
          )}
        </div>
        {dirty ? (
          <button
            className="quiet"
            onClick={() => {
              edit(pack.seed);
              fail('');
            }}
          >
            {tr('撤销编辑')}
          </button>
        ) : (
          <button className="quiet" data-key="" onClick={() => manifest.current?.click()}>
            <Icon id="open" />
            {tr('从私有清单恢复题号')}
          </button>
        )}
        <input
          hidden
          ref={manifest}
          type="file"
          accept=".json"
          onChange={(e) => upload('key', e.currentTarget)}
        />
      </fieldset>
      <fieldset disabled={busy || dirty}>
        <h3>{tr('导出标准题包')}</h3>
        <p>{tr('公开包包含 4 道图声题和 2 道对照题，均为中文。只分享公开题面，私有清单含答案。')}</p>
        <div className="actions">
          <button
            className="outline"
            data-public=""
            onClick={() =>
              task(async () => {
                download('kinetica-r0-public.zip', (await materials(pack)).publicZip());
              })
            }
          >
            <Icon id="save" />
            {tr('公开题面 ZIP')}
          </button>
          <button
            className="outline"
            data-private=""
            onClick={() =>
              task(async () => {
                saveJSON('manifest.json', (await materials(pack)).manifest);
              })
            }
          >
            <Icon id="save" />
            {tr('私有清单 JSON')}
          </button>
        </div>
      </fieldset>
      <fieldset disabled={busy || dirty}>
        <h3>{tr('导入答卷评分')}</h3>
        <p>{tr('先恢复对应题包，再选择答题时使用的条件。答卷只包含题号和方向，漏答也计入分母。')}</p>
        <div className="actions">
          <select
            aria-label={tr('实验条件')}
            value={condition}
            onChange={(e) => choose(e.target.value as Condition)}
          >
            {Object.entries(conditions).map(([key, title]) => (
              <option value={key} key={key}>
                {tr(title)}
              </option>
            ))}
          </select>
          <button className="primary" data-import="" onClick={() => answer.current?.click()}>
            {tr('选择答卷 JSON')}
            <Icon id="arrow" />
          </button>
        </div>
        <input
          hidden
          type="file"
          ref={answer}
          accept=".json"
          onChange={(e) => upload('answer', e.currentTarget)}
        />
      </fieldset>
      {message && <p role="status">{tr(message)}</p>}
      {error && <p role="alert">{tr(error)}</p>}
    </dialog>
  );
}
