import { useLayoutEffect, useRef, useState } from 'react';
import type { Rig } from './physics';
import { loadSession, start, type Session } from './session';

const keyFor = (rig: Rig) => 'kinetica.resonance.v1@' + new URL('.', location.href).pathname + '|' + rig;
type Draft = { project: Session; saved?: string | null; pending: string | null };

// Keep the last successful solve intact until the new request returns.
// A reload or a workspace switch can interrupt the worker at any point.
function restore(rig: Rig): Draft {
  const key = keyFor(rig);
  try {
    const saved = localStorage.getItem(key);
    const project = saved === null ? start(rig) : loadSession(saved);
    if (project.params.rig === rig) {
      const pending = localStorage.getItem(key + '|pending');
      if (pending) {
        try {
          const { base, next } = JSON.parse(pending);
          if (base === saved && typeof next === 'string') {
            const candidate = loadSession(next);
            if (candidate.params.rig === rig) return { project: candidate, saved, pending };
          }
        } catch {
          /* A damaged journal never masks a valid saved project. */
        }
      }
      return { project, saved, pending };
    }
  } catch {}
  return { project: start(rig), saved: undefined, pending: null };
}
export const readDrafts = () => ({ twins: restore('twins'), butterfly: restore('butterfly') });

export function useDraft(
  origin: ReturnType<typeof readDrafts>,
  project: Session,
  solved: boolean,
  failed: boolean,
) {
  const [status, setStatus] = useState('');
  const known = useRef({ twins: { ...origin.twins }, butterfly: { ...origin.butterfly } });
  useLayoutEffect(() => {
    const rig = project.params.rig,
      key = keyFor(rig),
      journal = key + '|pending';
    const local = known.current[rig],
      next = JSON.stringify(project);
    function sync() {
      try {
        if (local.saved === undefined) return setStatus('无法自动保存，请导出工程');
        const saved = localStorage.getItem(key),
          pending = localStorage.getItem(journal);
        const staged = JSON.stringify({ base: saved, next });
        if (
          (saved !== local.saved && saved !== next) ||
          (pending && pending !== local.pending && pending !== staged)
        ) {
          setStatus('别处已更新，请导出此稿');
          return;
        }
        const untouched = saved === null && !origin[rig].pending && origin[rig].project === project;
        if (!solved && !failed && !untouched && next !== saved) {
          if (pending !== staged) localStorage.setItem(journal, staged);
          local.pending = staged;
          return;
        }
        if (solved && !untouched && next !== saved) {
          localStorage.setItem(key, next);
          local.saved = next;
        } else local.saved = saved;
        if (pending) localStorage.removeItem(journal);
        local.pending = null;
        setStatus(untouched ? '自动保存已开启' : '已保存在本机');
      } catch {
        setStatus('无法保存，请导出工程');
      }
    }
    sync();
    const changed = (e: StorageEvent) => {
      if (e.key === key || e.key === journal || e.key === null) sync();
    };
    window.addEventListener('storage', changed);
    return () => window.removeEventListener('storage', changed);
  }, [project, solved, failed, origin]);
  return status;
}
