import { useText, useLanguage, useMessage } from './language';
import { useRef, type ReactNode } from 'react';
import { Icon, Logo } from './icons';
import { loadSession, type Session } from './resonance/session';
import { parse, type Log, type Scene } from './workshop/model';
import { version } from '../package.json';

type Space = 'workshop' | 'resonance';
export type Incoming =
  | { space: 'workshop'; scene: Scene; history?: Log; migrated: boolean }
  | { space: 'resonance'; project: Session };
export type Inbox = {
  incoming?: Incoming;
  deliver: (item?: Incoming) => void;
};

// Validate before navigating. Each editor still runs its own load and history logic.
async function readFile(file: File): Promise<Incoming> {
  if (file.size > 262144) throw Error('文件超过 256 KiB。');
  const text = (await file.text()).replace(/^\uFEFF/, '');
  const raw = JSON.parse(text);
  if (raw?.version === 'kinetica/resonance/1') {
    if (file.size > 32768) throw Error('实验工程超过 32 KiB。');
    return { space: 'resonance', project: loadSession(text) };
  }
  if (typeof raw?.version !== 'string' || !raw.version.startsWith('kinetica/'))
    throw Error('请选择 KINETICA 导出的实验、作品或操作记录 JSON 文件。');
  return {
    space: 'workshop',
    scene: parse(text),
    history: raw.version === 'kinetica/history/1' ? raw : undefined,
    migrated: raw.version === 'kinetica/1',
  };
}
type BarProps = Pick<Inbox, 'deliver'> & {
  space: Space;
  help: () => void;
  save: () => void;
  notify: (message: string) => void;
  documentTools?: ReactNode;
  children: ReactNode;
};
export function WorkspaceBar({ space, help, save, notify, documentTools, children, deliver }: BarProps) {
  const tr = useText();
  const { language, toggle } = useLanguage();
  const describe = useMessage();

  const input = useRef<HTMLInputElement>(null);
  const studio = space === 'workshop';
  async function importFile(file?: File) {
    if (!file) return;
    try {
      deliver(await readFile(file));
    } catch (e) {
      const reason =
        e instanceof Error && !(e instanceof SyntaxError) && !(e instanceof TypeError)
          ? describe(e.message)
          : tr('文件格式有误，请选择完整的 KINETICA 工程 JSON。');
      notify(tr('没有导入。') + reason);
    }
  }
  return (
    <header className={'ks-bar ' + (studio ? 'ks-work' : 'rn-bar')}>
      <div className="ks-brand">
        <Logo />
        KINETICA<small>{version}</small>
      </div>
      <div className="ks-tabs" role="navigation" aria-label={tr('工作区')}>
        {(['resonance', 'workshop'] as const).map((id) => {
          const name = id === 'workshop' ? tr('自由工坊') : tr('共振实验');
          return (
            <button
              key={id}
              data-go={id}
              aria-current={space === id ? 'page' : undefined}
              title={id === space ? name : id === 'resonance' ? tr('回到共振实验') : tr('打开自由工坊')}
              onClick={() => {
                if (id !== space) location.hash = id;
              }}
            >
              <Icon id={id === 'resonance' ? 'wave' : 'linkage'} />
              {name}
            </button>
          );
        })}
      </div>
      {documentTools && <div className="ks-doc">{documentTools}</div>}
      <div className="ks-actions">
        <div className="ks-local">{children}</div>
        <div className="ks-files">
          <button
            className="ks-language"
            onClick={toggle}
            lang={language === 'en' ? 'zh-CN' : 'en'}
            title={language === 'en' ? 'Switch to Chinese' : '切换到英文'}
            aria-label={language === 'en' ? 'Switch to Chinese' : '切换到英文'}
          >
            <Icon id="globe" />
            {language === 'en' ? '中文' : 'EN'}
          </button>
          <button title={studio ? tr('快速指南') : tr('操作指南')} onClick={help}>
            <Icon id="help" />
            <span className="ks-guide">{tr('指南')}</span>
          </button>
          <button title={tr('导入实验、作品或操作记录')} onClick={() => input.current?.click()}>
            <Icon id="open" />
            <span>{tr('导入')}</span>
          </button>
          <button title={studio ? tr('保存与导出') : tr('导出实验')} className="primary" onClick={save}>
            <Icon id="save" />
            <span>{tr('导出')}</span>
          </button>
        </div>
      </div>
      <input
        ref={input}
        type="file"
        hidden
        accept=".json,application/json"
        onChange={(e) => {
          void importFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
    </header>
  );
}
