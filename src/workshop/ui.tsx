import { useLanguage, useText, useMessage, useProjectName } from '../language';
import { useState, useRef, useEffect, useLayoutEffect, useMemo, type PointerEvent as Ev } from 'react';
import { Icon } from '../icons';
import { WorkspaceBar, type Inbox } from '../shell';
import { KMusic, type PCM } from '../music';
import { Transport, useAudio } from './player';
import { SoundButton } from '../SoundButton';
import {
  type Action,
  type Log,
  type Item,
  type Scene,
  apply,
  replay,
  lookup,
  fresh,
  names,
  pen,
  deps,
  partsOf,
  styles,
  blank,
} from './model';
import { position, compile, rendezvous, type XY, type State } from './solver';
import { type Study, raw, reports } from './ensemble';
import { hues, print, monogram, paper } from './print';
import { drawGrowth } from './growth';
import { useLibrary, Library } from './library';
import { assembly, affected, duplicate, translate, removeSelected } from './selection';
import { hasDynamics, isDynamic } from './model';
import { example, catalog, labCatalog } from './examples';
import { Editor, Mark, sections, keys } from './editor';
import { CanvasView } from './CanvasView';
import { FlowerStart } from './Flowers';
import { Builder } from './Builder';
import { PartGuide } from './PartGuide';
import { partsGuide, type PartKind } from './partNotes';
import { RemovalDialog } from './RemovalDialog';
import { drawOutline, useSketch } from './sketch';
import {
  aim,
  baseAt,
  canDraw,
  drawPlacement,
  missingSupport,
  needsAnchor,
  type BaseAction,
  type Placement,
  type Point,
} from './placement';
import {
  type Tool,
  type Mode,
  type View,
  initial,
  tools,
  modes,
  hint,
  frame,
  projection,
  round,
  partial,
  near,
  bar,
  dragEdit,
  buildPart,
  backdrop,
  live,
} from './canvas';
declare const EMBEDDED_WORKER: string;
type Media = { result: Study; art: string; seal: string };
type Layer = 'parts' | 'guide' | 'save' | 'gallery' | 'delete' | 'title' | 'new' | null;
type Drag = {
  group?: string[];
  tapped?: string;
  marquee?: XY;
  item?: Item;
  x: number;
  y: number;
  state: State;
  t: number;
  view: View;
  action?: Action;
};
const seed = example('halo');
const effects = { still: '全图', grow: '生长', trail: '残影' } as const;
const msg = (e: unknown) => (e instanceof Error ? e.message : String(e));
const startLog = (s: Scene): Log => ({ version: 'kinetica/history/1', initial: s, actions: [] });
const safeTitle = (s: string) => 'KINETICA-' + s.replace(/[^\p{L}\p{N} _-]/gu, '_');
function download(file: string, payload: unknown) {
  const data =
    payload instanceof Uint8Array
      ? new Blob([payload as Uint8Array<ArrayBuffer>], { type: 'audio/wav' })
      : typeof payload === 'string'
        ? new Blob([payload], { type: 'image/svg+xml' })
        : new Blob([JSON.stringify(payload)], { type: 'application/json' });
  const a = document.createElement('a'),
    url = URL.createObjectURL(data);
  a.href = url;
  a.download = file;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 12000);
}
function GalleryPic({ id }: { id: string }) {
  const art = useMemo(() => {
    const s = example(id),
      at = compile(s),
      paths = s.pens.map(() => [] as XY[]);
    let x = Infinity,
      y = Infinity,
      u = -Infinity,
      v = -Infinity;
    for (let j = 0; j <= 980; j++) {
      const state = at((16 * j) / 980);
      s.pens.forEach((pen, i) => {
        const p = position(state, pen);
        paths[i].push(p);
        x = Math.min(x, p.x);
        u = Math.max(u, p.x);
        y = Math.min(y, p.y);
        v = Math.max(v, p.y);
      });
    }
    return (
      <svg width="106" height="96" viewBox={[x - 18, -v - 18, u - x + 36, v - y + 36].join(' ')}>
        {paths.map((path, i) => (
          <polyline
            key={i}
            points={path.map((p) => round(p.x) + ',' + round(-p.y)).join(' ')}
            fill="none"
            stroke={hues[s.pens[i].color]}
            strokeWidth={2.4}
          />
        ))}
      </svg>
    );
  }, [id]);
  return art;
}
export function Workshop({ incoming, deliver }: Inbox) {
  const tr = useText();
  const { language } = useLanguage();
  const toolName = (k: Tool) => tr(k === 'pick' || language === 'en' ? tools[k] : names[k]);
  const describe = useMessage(),
    projectName = useProjectName();

  const [transport] = useState(() => {
    const player = new Transport();
    player.finite = true;
    player.seek(5.4);
    return player;
  });
  useLayoutEffect(() => {
    return () => {
      if (transport.playing) transport.toggle();
    };
  }, []);
  const [log, history] = useState<Log>(() => startLog(seed)),
    [future, redo] = useState<Action[]>([]);
  const current = useMemo(() => replay(log), [log]);
  const [preview, draft] = useState<Scene>(),
    s = preview ?? current;
  const [media, render] = useState<Media>(),
    [pcm, audio] = useState<PCM>(),
    [fault, fail] = useState(''),
    [notice, tell] = useState('');
  const [selected, select] = useState('C'),
    [tab, panel] = useState(0),
    [mode, display] = useState<Mode>('both'),
    [tool, setTool] = useState<Tool>('pick'),
    [placement, plan] = useState<Placement>({ ids: [] });
  const { ids, base: pending } = placement;
  const staged = useMemo(() => (pending ? apply(current, pending) : current), [current, pending]);
  const drawing = preview ?? staged;
  const [effect, effectMode] = useState<keyof typeof effects>(transport.playing ? 'grow' : 'still');
  const [group, selectGroup] = useState<string[]>([]),
    [marquee, boxing] = useState(false),
    [snap, magnet] = useState(true);
  const [comparison, freeze] = useState<Study>();
  const [welcome, showWelcome] = useState(false);
  const [compact, editOnPhone] = useState(false);
  const [view, camera] = useState(initial),
    [grid, dots] = useState(true),
    [focus, isolate] = useState(false);
  const [layer, modal] = useState<Layer>(null),
    [title, rename] = useState(''),
    [tick, refresh] = useState(0);
  const [demo, demoKind] = useState<PartKind>('motor');
  const resume = useRef(false);
  const removed = useRef(new WeakMap<Action, { from: string[]; tab: number; focusId: string }>());
  const [recovery, recover] = useState<{ action: Action; gone: Item[] }>();
  useEffect(() => {
    if (!recovery) return;
    const id = setTimeout(() => recover(undefined), 7000);
    return () => clearTimeout(id);
  }, [recovery]);
  const [revision, resize] = useState(0);
  const playerChange = () => refresh((i) => i + 1);
  useAudio(transport, playerChange);
  const drag = useRef<Drag>(undefined),
    point = useRef<XY>(undefined),
    cursor = useRef<Point>(undefined),
    stroke = useRef<{ pointer: number; x: number; y: number }>(undefined),
    // Store paired adds as standard history/1 actions for file compatibility.
    paired = useRef(new WeakSet<Action>()),
    needFit = useRef(true);
  const worker = useRef<Worker>(null),
    seq = useRef(0);
  const growth = useRef<HTMLCanvasElement>(null),
    rubber = useRef<HTMLDivElement>(null);
  const bg = useRef<HTMLCanvasElement>(null),
    fg = useRef<HTMLCanvasElement>(null),
    indicator = useRef<HTMLSpanElement>(null);
  const elapsed = useRef<HTMLElement>(null),
    scrubber = useRef<HTMLDivElement>(null),
    scroll = useRef<HTMLDivElement>(null);
  const r = preview ? undefined : media?.result;
  const library = useLibrary(log, (l) => load(replay(l), l), r);
  const free = mode === 'parts' || mode === 'both';
  const selection = group.length ? group : selected ? [selected] : [];
  const dynamic = hasDynamics(current);
  const streaming = mode !== 'seal' && effect !== 'still';
  const clearGroup = () => {
    selectGroup([]);
    boxing(false);
  };
  function multi(list: string[], keepOne = false) {
    if (!list.length) {
      clearGroup();
      select('');
      return;
    }
    pick('pick');
    panel(0);
    select(list[0]);
    selectGroup(list.length > 1 || keepOne ? list : []);
    boxing(false);
  }
  function selectAssembly() {
    if (!selection.length) {
      tell(tr('先选中一个部件。'));
      return;
    }
    multi(assembly(current, selection));
  }
  function boxTool() {
    pick('pick');
    if (!free) display('parts');
    if (transport.playing) seek(transport.time());
    boxing(!marquee);
  }
  function setEffect(key: keyof typeof effects) {
    if (tool !== 'pick') pick('pick');
    effectMode(key);
    if (key !== 'still' && mode === 'seal') showMode('art');
    if (key !== 'still' && (!transport.playing || transport.time() >= 16)) {
      transport.seek(0);
      if (!transport.playing) transport.toggle();
      playerChange();
    }
  }
  const clearPlacement = () => {
    stroke.current = undefined;
    cursor.current = undefined;
    point.current = undefined;
    plan({ ids: [] });
  };
  const pick = (t: Tool) => {
    clearPlacement();
    showWelcome(false);
    setTool(t);
    boxing(false);
    if (t !== 'pick') {
      toCanvas();
      selectGroup([]);
      panel(0);
      scroll.current?.scrollTo(0, 0);
    }
    if (t === 'pendulum' || t === 'spring') seek(0);
    tell('');
    if (t !== 'pick') {
      if (transport.playing) {
        transport.toggle();
        playerChange();
      }
      if (!free) {
        display('parts');
        needFit.current = true;
      }
    }
  };
  const toggle = () => {
    if (tool !== 'pick') pick('pick');
    if (!fault) {
      transport.toggle();
      playerChange();
    }
  };
  function seek(t: number) {
    if (transport.playing) transport.toggle();
    transport.seek(Math.min(transport.finite ? 16 : 15.99999, Math.max(0, t)));
    playerChange();
  }
  function choose(id: string, extra = false) {
    if (extra) {
      multi(
        selection.includes(id) ? selection.filter((x) => x !== id) : [...selection, id],
        group.length > 0,
      );
      return;
    }
    clearGroup();
    select(id);
    pick('pick');
    if (lookup(s, id)?.kind !== 'pen' || tab !== 1) panel(0);
    scroll.current?.scrollTo(0, 0);
  }
  function changeTab(n: number) {
    if (s.parts.length && free && matchMedia('(max-width:800px)').matches) editOnPhone(true);
    if (tool !== 'pick') pick('pick');
    if (n !== 0) clearGroup();
    panel(n);
    if ((n === 1 || n === 3) && s.pens.length && lookup(s, selected)?.kind !== 'pen')
      select(s.pens[0].id);
    if (n === 1 && mode === 'parts' && s.pens.length) showMode('both');
    scroll.current?.scrollTo(0, 0);
  }
  function scrubPart(action?: Action) {
    if (!action) {
      draft(undefined);
      return;
    }
    try {
      const candidate = apply(current, action);
      if (transport.playing) seek(transport.time());
      draft(candidate);
      tell('');
    } catch (e) {
      draft(undefined);
      tell(describe(msg(e)));
    }
  }
  function resetMedia() {
    recover(undefined);
    draft(undefined);
    seq.current++;
    render(undefined);
    audio(undefined);
    transport.use();
    fail('');
    tell('');
  }
  function send(a: Action, base?: BaseAction) {
    try {
      const next = apply(base ? apply(current, base) : current, a);
      const additions = base ? [base, a] : [a];
      if (base) paired.current.add(a);
      if (tool !== 'pick' && a.op !== 'add') pick('pick');
      if (hasDynamics(next) && a.op === 'set' && isDynamic(lookup(next, a.id)!)) {
        const start = transport.playing;
        transport.seek(0);
        if (!start) playerChange();
        needFit.current = true;
      }
      if (
        a.op === 'set' &&
        ['r', 'along', 'length', 'offset', 'on', 'at', 'a', 'b', 'drive', 'ra', 'rb', 'x', 'y'].some(
          (k) => k in a.patch,
        ) &&
        !drag.current
      )
        needFit.current = true;
      let { initial, actions } = log;
      while (
        actions.length + additions.length > 80 ||
        new TextEncoder().encode(
          JSON.stringify({ ...log, initial, actions: [...actions, ...additions] }),
        ).length > 262144
      ) {
        const count = actions[1] && paired.current.has(actions[1]) ? 2 : 1;
        initial = actions.slice(0, count).reduce(apply, initial);
        actions = actions.slice(count);
      }
      if (a.op === 'load' && a.scene.parts.length && a.scene.pens.length === 0) display('parts');
      if (!next.pens.length && (mode === 'art' || mode === 'seal')) display('parts');
      if (a.op === 'add') choose(a.item.id);
      if (a.op === 'style' && a.patch.style && mode === 'parts' && s.pens.length) display('both');
      history({ ...log, initial, actions: [...actions, ...additions] });
      redo([]);
      resetMedia();
      return true;
    } catch (e) {
      tell(describe(msg(e)));
      return false;
    }
  }
  function undo(forward = false) {
    if (ids.length) {
      cancel();
      return;
    }
    const a = forward ? future[0] : log.actions.at(-1);
    if (!a) return;
    clearGroup();
    const count = paired.current.has(forward ? future[1] : a) ? 2 : 1;
    const actions = forward ? [...log.actions, ...future.slice(0, count)] : log.actions.slice(0, -count),
      next = replay({ ...log, actions });
    redo(forward ? future.slice(count) : [...log.actions.slice(-count), ...future]);
    history({ ...log, actions });
    if (a.op === 'load') {
      needFit.current = true;
      display(next.pens.length ? 'both' : 'parts');
      camera(initial());
    }
    if (!next.pens.length) display('parts');
    const last = actions.at(-1);
    const id = forward && last?.op === 'add' ? last.item.id : lookup(next, selected)?.id;
    select(id ?? partsOf(next).at(-1)?.id ?? '');
    if (!next.pens.length) panel(0);
    if (forward && last?.op === 'add' && last.item.kind === 'pen') {
      display('both');
      panel(1);
    }
    if (a.op === 'set' || a.op === 'add' || a.op === 'delete') needFit.current = true;
    if (!next.parts.length) editOnPhone(false);
    pick('pick');
    showWelcome(!next.parts.length);
    resetMedia();
    const deletion = removed.current.get(a);
    if (deletion) {
      if (forward) {
        finishRemoval(next, deletion.focusId, deletion.tab);
        recover({ action: a, gone: partsOf(current).filter((n) => !lookup(next, n.id)) });
      } else {
        select(deletion.from[0]);
        if (deletion.from.length > 1) selectGroup(deletion.from);
        panel(deletion.tab === 1 ? 1 : 0);
        display(next.pens.length ? 'both' : 'parts');
        scroll.current?.scrollTo(0, 0);
      }
    }
  }
  function load(scene: Scene, imported?: Log) {
    if (imported) {
      history(imported);
      redo([]);
      resetMedia();
    } else if (!send({ op: 'load', scene })) return false;
    clearGroup();
    editOnPhone(false);
    freeze(undefined);
    modal(null);
    panel(0);
    pick(scene.parts.length ? 'pick' : 'motor');
    showWelcome(!scene.parts.length);
    camera(initial());
    needFit.current = !!scene.parts.length;
    select(
      scene.parts.find(isDynamic)?.id ??
        scene.parts.find((x) => x.kind === 'motor')?.id ??
        scene.parts[0]?.id ??
        '',
    );
    display(scene.pens.length ? 'both' : 'parts');
    transport.finite = hasDynamics(scene);
    transport.seek(0);
    if (
      scene.parts.length &&
      !transport.playing &&
      !matchMedia('(prefers-reduced-motion: reduce)').matches
    )
      transport.toggle();
    playerChange();
    scroll.current?.scrollTo(0, 0);
    return true;
  }
  function copy() {
    if (group.length > 1) {
      try {
        const d = duplicate(current, group);
        if (send(d.action)) {
          multi(d.ids);
          needFit.current = true;
        }
      } catch (e) {
        tell(describe(msg(e)));
      }
      return;
    }
    const n = lookup(current, selected);
    if (!n) return;
    const id = fresh(current, n.kind === 'pen' ? 'P' : 'N'),
      item = { ...n, id };
    switch (item.kind) {
      case 'fixed':
        item.x += 15;
        break;
      case 'pendulum':
        item.angle = (item.angle + 24) % 360;
        break;
      case 'spring':
        item.angle = (item.angle + 45) % 360;
        break;
      case 'motor':
        item.phase = (item.phase + 120) % 360;
        break;
      case 'gear':
        item.azimuth = (item.azimuth + 90) % 360;
        break;
      case 'pen':
        item.color = (item.color + 1) % 6;
      case 'socket':
        item.offset += 12;
        break;
      default:
        item.side *= -1;
    }
    send({ op: 'add', item });
  }
  function explain(kind: PartKind) {
    demoKind(kind);
    resume.current = transport.playing;
    if (resume.current) seek(transport.time());
    modal('parts');
  }
  function closeGuide(use?: PartKind) {
    modal(null);
    if (use) {
      pick(use);
    } else if (resume.current && !transport.playing && !fault) {
      transport.toggle();
      playerChange();
    }
    resume.current = false;
  }
  function remove() {
    if (tool !== 'pick' || preview || !selection.length || !lookup(current, selected)) return;
    if (affected(current, selection).size > 1) modal('delete');
    else commitRemoval();
  }
  function commitRemoval(replacement?: Scene) {
    const action: Action = replacement
      ? { op: 'load', scene: replacement }
      : selection.length > 1
        ? removeSelected(current, selection)
        : { op: 'delete', id: selected };
    const next = apply(current, action);
    const gone = partsOf(current).filter((n) => !lookup(next, n.id));
    // After removing a part, return to its surviving support. Stay with
    // the other pens when editing a multi-pen drawing.
    const parent = gone.flatMap(deps).find((id) => lookup(next, id));
    const focusId = (tab === 1 ? next.pens[0]?.id : undefined) ?? parent ?? next.parts.at(-1)?.id ?? '';
    if (!send(action)) return;
    removed.current.set(action, { from: selection, tab, focusId });
    finishRemoval(next, focusId, tab);
    recover({ action, gone });
  }
  function finishRemoval(next: Scene, focusId: string, fromTab: number) {
    modal(null);
    clearGroup();
    showWelcome(!next.parts.length);
    if (!next.parts.length) {
      toCanvas();
      if (focus) isolate(false);
      camera(initial());
    }
    if (!next.pens.length) display('parts');
    select(focusId);
    panel(fromTab === 1 && lookup(next, focusId)?.kind === 'pen' ? 1 : 0);
    scroll.current?.scrollTo(0, 0);
    needFit.current = !!next.parts.length;
  }
  function showMode(m: Mode) {
    editOnPhone(false);
    pick('pick');
    display(m);
    needFit.current = true;
    resize((i) => i + 1);
  }
  function join(a: string, b: string) {
    try {
      const { index, action } = rendezvous(current, a, b, transport.time());
      pick('pick');
      seek(index / 240);
      if (send(action)) {
        needFit.current = true;
        if (!free) display('both');
        tell(b + tr(' 的安装位置已更新，两笔在 ') + (index / 240).toFixed(4) + tr(' s 重合。'));
      }
    } catch (e) {
      tell(describe(msg(e)));
    }
  }
  function revert() {
    if (!comparison) return;
    send({ op: 'load', scene: comparison.scene });
    clearGroup();
    freeze(undefined);
    needFit.current = true;
    if (!lookup(comparison.scene, selected))
      select(comparison.scene.parts.find(isDynamic)?.id ?? comparison.scene.parts[0]?.id ?? '');
  }
  function contrast(id: string) {
    const n = lookup(s, id);
    if (!r || !n || !isDynamic(n)) return;
    if (comparison && lookup(comparison.scene, id)?.kind === n.kind) {
      revert();
      return;
    }
    if (
      send({ op: 'set', id, patch: { damping: n.damping ? 0 : n.kind === 'pendulum' ? 0.18 : 0.045 } })
    ) {
      freeze(r);
      if (!transport.playing) {
        transport.toggle();
        playerChange();
      }
    }
  }
  useLayoutEffect(() => {
    if (transport.finite === dynamic) return;
    const t = transport.time();
    transport.finite = dynamic;
    transport.seek(t === 16 ? 0 : t);
  }, [dynamic]);
  useEffect(() => {
    if (!notice) return;
    const id = setTimeout(() => tell(''), 4400);
    return () => clearTimeout(id);
  }, [notice]);
  useEffect(() => {
    const url = URL.createObjectURL(new Blob([EMBEDDED_WORKER], { type: 'text/javascript' }));
    const w = (worker.current = new Worker(url));
    w.onmessage = ({ data: d }) => {
      if (d.seq !== seq.current) return;
      if (d.error) {
        if (d.audioError) {
          tell(describe(d.error));
          return;
        }
        fail(d.error);
        display('parts');
        if (transport.playing) {
          transport.toggle();
          playerChange();
        }
        return;
      }
      if (d.pcm) {
        audio(d.pcm);
        transport.use(d.pcm);
        return;
      }
      render(d);
      if (d.result.tracks.length) w.postMessage({ seq: d.seq, score: d.result.score });
    };
    w.onerror = () => fail(tr('后台计算未启动，请用新版 Chrome 或 Edge 打开。'));
    const watch = new ResizeObserver(() => resize((i) => i + 1));
    watch.observe(fg.current!);
    return () => {
      watch.disconnect();
      w.terminate();
      URL.revokeObjectURL(url);
    };
  }, []);
  const sketch = useSketch(worker, preview);
  const drawingView = useMemo(() => {
    const el = bg.current;
    if (!el || !sketch?.result || !el.clientWidth || !el.clientHeight || drag.current) return view;
    const b = sketch.result.box;
    const { to } = projection(el.clientWidth, el.clientHeight, view);
    const min = to({ x: b.x0, y: b.y1 }),
      max = to({ x: b.x1, y: b.y0 });
    return min.x < 0 || min.y < 0 || max.x > el.clientWidth || max.y > el.clientHeight
      ? frame(b, el.clientWidth, el.clientHeight, 1.18)
      : view;
  }, [sketch, view, revision]);
  useEffect(() => {
    const n = ++seq.current;
    const timer = setTimeout(() => worker.current?.postMessage({ seq: n, scene: current }), 40);
    return () => clearTimeout(timer);
  }, [current]);
  useLayoutEffect(() => {
    const c = bg.current!;
    if (r && needFit.current && s.parts.length && c.clientHeight && c.clientWidth) {
      needFit.current = false;
      camera(
        frame(
          mode === 'art' ? r.ink : r.box,
          c.clientWidth,
          c.clientHeight,
          mode === 'art' ? 1.16 : 1.18,
        ),
      );
    }
  }, [mode, r, revision]);
  const src = mode === 'seal' ? media?.seal : streaming ? undefined : media?.art;
  const [img, image] = useState<{ source: string; pic: HTMLImageElement }>();
  useEffect(() => {
    image(undefined);
    if (!src) return;
    const url = URL.createObjectURL(new Blob([src], { type: 'image/svg+xml' })),
      pic = new Image();
    pic.onload = () => image({ source: src, pic });
    pic.onerror = () => tell(tr('当前浏览器无法显示图版，请导出 SVG 查看。'));
    pic.src = url;
    return () => {
      pic.onload = pic.onerror = null;
      URL.revokeObjectURL(url);
    };
  }, [src]);
  useLayoutEffect(() => {
    const c = bg.current!;
    backdrop(c, mode, r, drawingView, grid, img?.source === src ? img?.pic : undefined, streaming);
    if (sketch?.result && mode !== 'seal')
      drawOutline(
        c,
        drawing,
        sketch.result,
        drawingView,
        mode !== 'parts' && drawing.settings.style === 'ink',
      );
    if (comparison && mode !== 'seal' && r) {
      const ctx = c.getContext('2d')!,
        { to } = projection(c.clientWidth, c.clientHeight, view);
      ctx.save();
      ctx.strokeStyle = s.settings.style === 'ink' && mode !== 'parts' ? '#4e57557a' : '#e1edfb91';
      ctx.setLineDash([4, 5]);
      ctx.lineWidth = 1.1;
      for (const track of comparison.tracks) {
        ctx.beginPath();
        for (const point of track.path) {
          const p = to(point);
          ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
      }
      ctx.restore();
    }
  }, [img, mode, r, view, grid, revision, src, streaming, comparison, sketch, drawingView, drawing]);
  useLayoutEffect(() => {
    const at = compile(drawing),
      node = document.querySelector('#position'),
      power = document.querySelector('#power-line'),
      energy = document.querySelector<HTMLOutputElement>('#joules');
    let id = 0,
      last = NaN,
      previous: XY | undefined;
    function draw() {
      const t =
        preview && !drag.current && dynamic && s.parts.some((n) => n.id === selected && isDynamic(n))
          ? 0
          : transport.time();
      if (t >= 16 && transport.playing && transport.finite) {
        transport.toggle();
        playerChange();
      }
      if (last === t && previous === point.current) {
        id = requestAnimationFrame(draw);
        return;
      }
      last = t;
      previous = point.current;
      let state: State;
      try {
        state = at(t);
      } catch {
        state = partial(drawing, t);
      }
      if (streaming && growth.current) drawGrowth(growth.current, r, view, t, effect, mode);
      live(
        fg.current!,
        drawing,
        state,
        mode,
        r,
        t,
        drawingView,
        tool !== 'pick' ? '' : group.length ? group : selected,
        ids,
        tool !== 'pick',
        !focus && !transport.playing && !group.length && tool === 'pick' && chosen
          ? tr(names[chosen.kind]) + ' ' + chosen.id
          : undefined,
      );
      if (tool !== 'pick' && free) {
        const target = cursor.current ? aim(drawing, state, tool, ids, cursor.current, snap) : undefined;
        drawPlacement(
          fg.current!,
          view,
          drawing,
          state,
          tool,
          ids,
          target,
          mode !== 'parts' && s.settings.style === 'ink',
        );
      }
      if (indicator.current) indicator.current.style.left = (100 * t) / 16 + '%';
      scrubber.current?.setAttribute('aria-valuenow', t.toFixed(2));
      scrubber.current?.setAttribute('aria-valuetext', t.toFixed(2) + tr(' 秒'));
      if (elapsed.current) elapsed.current.textContent = t.toFixed(2).padStart(5, '0');
      if (power && energy) {
        const val = state[energy.dataset.part!]?.energy;
        energy.textContent = val === undefined ? '—' : val.toPrecision(3);
        power.setAttribute('transform', 'translate(' + (t * 300) / 16 + ',0)');
      }
      if (node) node.setAttribute('transform', 'translate(' + (t * 300) / 16 + ',0)');
      id = requestAnimationFrame(draw);
    }
    draw();
    return () => cancelAnimationFrame(id);
  }, [
    drawing,
    mode,
    r,
    view,
    selected,
    ids,
    tool,
    tab,
    revision,
    tick,
    effect,
    streaming,
    group,
    tr,
    snap,
    drawingView,
    dynamic,
    preview,
    focus,
  ]);
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (library.visible || layer === 'parts' || layer === 'delete') return;
      if (e.key === 'Escape') {
        if (layer) modal(null);
        else if (drag.current) up(true);
        else if (tool !== 'pick' || marquee) cancel();
        else if (group.length) clearGroup();
        else if (compact) editOnPhone(false);
        else isolate(false);
        return;
      }
      const input = e.target instanceof HTMLInputElement && e.target.type === 'range';
      if (
        layer ||
        (!input && /INPUT|SELECT|TEXTAREA/.test((e.target as HTMLElement)?.tagName)) ||
        drag.current ||
        preview
      )
        return;
      const k = e.key.toLowerCase();
      if (e.ctrlKey || e.metaKey) {
        if (k === 'z' || k === 'y') {
          e.preventDefault();
          undo(e.shiftKey || k === 'y');
        }
        if (k === 'd') {
          e.preventDefault();
          copy();
        }
        if (k === 'a') {
          e.preventDefault();
          multi(partsOf(s).map((p) => p.id));
        }
        if (k === 's') {
          e.preventDefault();
          modal('save');
        }
        return;
      }
      if (input) return;
      if (k === ' ' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        toggle();
      }
      if (k === 'b') boxTool();
      if (k === 'g') selectAssembly();
      if (k === 'v') pick('pick');
      if (k === 'p') pick('pen');
      if (k === 'r') {
        pick('pick');
        transport.seek(0);
        if (!transport.playing && !fault && s.parts.length) transport.toggle();
        playerChange();
      }
      if ((k === 'delete' || k === 'backspace') && tool === 'pick' && free && !marquee && !e.altKey) {
        e.preventDefault();
        if (!e.repeat) remove();
      }
      if (k === 'f') {
        needFit.current = true;
        resize((i) => i + 1);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });
  function world(e: Ev<HTMLCanvasElement>, v = view) {
    const b = e.currentTarget.getBoundingClientRect(),
      { from, scale } = projection(b.width, b.height, v);
    const q = from({ x: e.clientX - b.left, y: e.clientY - b.top });
    const gridSnap = (n: number) =>
      e.shiftKey || (snap && tool !== 'pick') ? Math.round(n / 5) * 5 : round(n);
    return {
      p: { x: gridSnap(q.x), y: gridSnap(q.y) },
      raw: q,
      radius: (e.pointerType === 'touch' ? 22 : snap ? 19 : 10) / scale,
      scale,
    };
  }
  function toCanvas() {
    editOnPhone(false);
    if (matchMedia('(max-width: 800px)').matches)
      requestAnimationFrame(() => fg.current?.closest('main')?.scrollTo(0, 0));
  }
  function completed(a: Action, base?: BaseAction) {
    if (!send(a, base)) return;
    if (a.op === 'add' && a.item.kind === 'pen') {
      display('both');
      panel(1);
      effectMode('still');
      needFit.current = true;
    } else {
      panel(0);
      if (!free) display(s.pens.length ? 'both' : 'parts');
    }
    return true;
  }
  function attachPen(id: string) {
    if (completed({ op: 'add', item: pen(fresh(current, 'P'), id, current.pens.length) }) && !compact)
      toCanvas();
  }
  function pickAnchor(id: string, base?: BaseAction) {
    if (base) apply(current, base);
    cursor.current = undefined;
    point.current = undefined;
    plan({ ids: [...ids, id], base });
    showWelcome(false);
    scroll.current?.scrollTo(0, 0);
    tell('');
  }
  // Shortcuts and manual placement share the same geometry and command history.
  function addArm(kind: 'motor' | 'pendulum' | 'spring', id?: string, movePen?: string) {
    try {
      const base = id ? pending : baseAt(current, { x: 0, y: 0 });
      const scene = base ? apply(current, base) : current;
      const t = kind === 'motor' ? transport.time() : 0;
      const state = partial(scene, t);
      const parent = id ?? base!.item.id;
      const q = state[parent];
      if (!q) throw Error('轴已失效，请重新选择。');
      const { x, y } = q.tip;
      const tip =
        kind === 'pendulum'
          ? { x: x + 45, y: y - 78 }
          : kind === 'spring'
            ? { x: x + 96, y }
            : id && !base
              ? { x: x + 48, y: y + 14 }
              : { x: x - 45, y: y + 60 };
      const action = buildPart(scene, state, kind, [parent], tip, t, 0);
      const host = lookup(scene, parent);
      if (
        action.op === 'add' &&
        action.item.kind === 'motor' &&
        host?.kind === 'motor' &&
        host.turns < 0
      )
        action.item.turns = 4;
      if (movePen && action.op === 'add') {
        const added = apply(scene, action);
        const next = apply(added, { op: 'set', id: movePen, patch: { on: action.item.id, arm: 0 } });
        if (!send({ op: 'load', scene: next })) return;
        choose(action.item.id);
        if (!free) display('both');
        effectMode('still');
      } else if (!completed(action, base)) return;
      seek(t);
      needFit.current = true;
      if (!compact) toCanvas();
      return true;
    } catch (e) {
      tell(describe(msg(e)));
    }
  }
  function place(e: Ev<HTMLCanvasElement>) {
    const pointer = world(e);
    const t = transport.time(),
      state = partial(staged, t);
    const target = aim(staged, state, tool, ids, pointer, snap);
    try {
      if (needsAnchor(tool, ids)) {
        const base = !target.anchor && canDraw(tool) ? baseAt(current, target.tip) : undefined;
        const id = target.anchor ?? base?.item.id;
        if (!id)
          throw Error(tool === 'gear' ? '请选择电机或齿轮的曲柄末端。' : '请选择另一根已存在的轴。');
        pickAnchor(id, base);
        if (canDraw(tool)) {
          e.currentTarget.setPointerCapture(e.pointerId);
          stroke.current = { pointer: e.pointerId, x: e.clientX, y: e.clientY };
        }
        return;
      }
      if (ids.some((id) => !state[id])) {
        clearPlacement();
        throw Error('轴已失效，请重新选择。');
      }
      if (target.invalid && !target.note) throw Error('在杆身或末端点一下才能安装。');
      const action = buildPart(staged, state, tool, ids, target.tip, t, pointer.radius, target.mount);
      completed(action, pending);
    } catch (e) {
      tell(describe(msg(e)));
    }
  }
  function finishStroke(e: Ev<HTMLCanvasElement>, cancel = false) {
    const start = stroke.current;
    if (!start || start.pointer !== e.pointerId) return;
    stroke.current = undefined;
    const b = e.currentTarget.getBoundingClientRect();
    if (
      cancel ||
      e.clientX < b.left ||
      e.clientX > b.right ||
      e.clientY < b.top ||
      e.clientY > b.bottom
    ) {
      clearPlacement();
      return;
    }
    if (Math.hypot(e.clientX - start.x, e.clientY - start.y) >= (e.pointerType === 'touch' ? 12 : 7))
      place(e);
    else {
      cursor.current = undefined;
      point.current = undefined;
    }
  }
  function down(e: Ev<HTMLCanvasElement>) {
    if (!e.isPrimary || e.button !== 0 || mode === 'seal' || stroke.current) return;
    if (tool !== 'pick') {
      place(e);
      return;
    }
    const { p, raw, radius } = world(e),
      t = transport.time(),
      state = partial(current, t);
    const hit = free ? near(current, state, raw, radius, tool, selected) : undefined;
    e.currentTarget.setPointerCapture(e.pointerId);
    const item =
      hit ?? (free ? lookup(current, bar(current, state, p, radius * 0.65)?.on ?? '') : undefined);
    if (free && (marquee || (!item && (e.shiftKey || e.ctrlKey)))) {
      if (transport.playing) seek(t);
      drag.current = { t, state, view, x: e.clientX, y: e.clientY, marquee: raw };
      return;
    }
    if (item) {
      if (e.ctrlKey || e.metaKey || e.shiftKey) {
        choose(item.id, true);
        return;
      }
      if (group.length) {
        if (!group.includes(item.id)) {
          choose(item.id, true);
          return;
        }
        if (transport.playing) seek(t);
        drag.current = { t, state, view, x: e.clientX, y: e.clientY, group, tapped: item.id };
        return;
      }
      choose(item.id);
      if (hit && isDynamic(hit) && t > 0) {
        seek(0);
        drag.current = { item: hit, t: 0, state: partial(current, 0), view, x: e.clientX, y: e.clientY };
        tell(tr('已回到起点。拖动末端设置释放位置。'));
        return;
      }
      if (transport.playing) seek(t);
      if (!hit) return;
    } else if (free) clearGroup();
    drag.current = { item: hit, t, state, view, x: e.clientX, y: e.clientY };
  }
  function move(e: Ev<HTMLCanvasElement>) {
    if (!e.isPrimary) return;
    const d = drag.current,
      pointer = world(e, d?.view),
      { p, raw, scale } = pointer;
    if (!d) {
      if (tool !== 'pick') {
        point.current = p;
        cursor.current = pointer;
      }
      return;
    }
    point.current = p;
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y;
    if (Math.hypot(dx, dy) < (e.pointerType === 'touch' ? 6 : 2) && !d.action && !d.marquee) return;
    if (d.marquee) {
      const box = rubber.current!,
        rect = e.currentTarget.getBoundingClientRect();
      point.current = raw;
      Object.assign(box.style, {
        display: 'block',
        left: Math.min(d.x, e.clientX) - rect.left + 'px',
        top: Math.min(d.y, e.clientY) - rect.top + 'px',
        width: Math.abs(dx) + 'px',
        height: Math.abs(dy) + 'px',
      });
      return;
    }
    if (d.group) {
      d.tapped = undefined;
      try {
        const step = (v: number) => (e.shiftKey ? Math.round(v / 5) * 5 : round(v));
        const a = translate(current, d.group, step(dx / scale), step(-dy / scale));
        draft(apply(current, a));
        d.action = a;
        tell('');
      } catch (e) {
        d.action = undefined;
        draft(undefined);
        tell(describe(msg(e)));
      }
      return;
    }
    if (!d.item) {
      camera({ ...d.view, cx: d.view.cx - dx / scale, cy: d.view.cy + dy / scale });
      return;
    }
    try {
      const a = dragEdit(d.item, p, d.state, d.t),
        next = apply(current, a);
      draft(next);
      d.action = a;
      tell('');
    } catch (e) {
      d.action = undefined;
      draft(undefined);
      tell(describe(msg(e)));
    }
  }
  function up(cancel = false) {
    const d = drag.current,
      action = d?.action;
    if (rubber.current) rubber.current.style.display = 'none';
    if (!cancel && d?.marquee && point.current) {
      const a = d.marquee,
        b = point.current;
      const list = partsOf(current)
        .filter((n) => {
          if (!d.state[n.kind === 'pen' ? n.on : n.id]) return false;
          const q = position(d.state, n);
          return (q.x - a.x) * (q.x - b.x) <= 0 && (q.y - a.y) * (q.y - b.y) <= 0;
        })
        .map((n) => n.id);
      multi(list);
      if (!list.length) tell(tr('没有框住轴或笔尖。'));
    }
    draft(undefined);
    if (!cancel && action) send(action);
    if (!cancel && d?.tapped) choose(d.tapped, true);
    drag.current = undefined;
  }
  useLayoutEffect(() => {
    if (incoming?.space !== 'workshop') return;
    isolate(false);
    library.close();
    if (incoming.history) {
      library.load(incoming.history);
      tell(tr('已恢复操作记录，可逐步撤销和重做。'));
    } else if (load(incoming.scene)) {
      tell(
        incoming.migrated
          ? tr('已迁移旧版运动，图像和音乐按新版重新生成。')
          : tr('已导入《') + projectName(incoming.scene.title) + tr('》。'),
      );
    }
    deliver();
  }, [incoming]);
  const light = mode === 'seal' || (mode !== 'parts' && s.settings.style === 'ink');
  const base = safeTitle(projectName(s.title));
  const save = (suffix: string, label: string, get: () => unknown, disabled = false) => (
    <button disabled={disabled} onClick={() => download(base + suffix, get())}>
      <span>{label}</span>
      <i>{suffix.split('.').at(-1)?.toUpperCase()}</i>
      <Icon id="save" />
    </button>
  );
  const ready = !!r?.tracks.length;
  function explainSilence() {
    if (transport.audioState === 'unavailable') tell(tr('当前浏览器未允许播放声音。'));
    else if (!s.pens.length) tell(tr('装上画笔，再按播放就能听到声音。'));
    else if (s.pens.every((p) => p.level === 0)) tell(tr('画笔音量都是 0，请在「合奏」里调高音量。'));
    else if (r && !r.score.notes.length) tell(tr('这条轨迹没有产生音符，试试移动笔尖。'));
  }
  const fitting = () => {
    needFit.current = true;
    resize((i) => i + 1);
  };
  const active = !!log.actions.length || !!ids.length;
  const chosen = lookup(s, selected);
  const showParts = () => explain(tool !== 'pick' ? tool : (chosen?.kind ?? 'motor'));
  const partsButton = (
    <button className="wk-parts-entry" aria-haspopup="dialog" onClick={showParts}>
      <Icon id="book" />
      {tr('认识部件')}
    </button>
  );
  const showStart = !s.parts.length && welcome && !marquee && !ids.length;
  const missing = missingSupport(s, tool, ids);
  const prepare = () => {
    if (addArm('motor', current.parts.find((n) => n.kind === 'fixed')?.id)) pick(tool);
  };
  const quick = free && !!chosen && !marquee && !group.length && !s.pens.length && tool === 'pick';
  const back = () => {
    cursor.current = undefined;
    point.current = undefined;
    plan({ ids: ids.slice(0, -1) });
    tell('');
  };
  const cancel = () => {
    pick('pick');
    showWelcome(!current.parts.length);
  };
  const openEditor = () => {
    changeTab(0);
    if (focus) isolate(false);
    scroll.current?.scrollTo(0, 0);
    requestAnimationFrame(() => {
      const section = scroll.current?.querySelector<HTMLElement>('.params');
      section?.focus({ preventScroll: true });
      if (section && scroll.current) {
        const grid = scroll.current;
        grid.scrollTop = Math.max(
          0,
          section.getBoundingClientRect().top - grid.getBoundingClientRect().top + grid.scrollTop,
        );
      }
    });
  };
  return (
    <main
      className={focus ? 'focus' : compact && free && s.parts.length ? 'wk-compact' : ''}
      data-preview={preview ? (sketch?.result ? 'outline' : 'pose') : undefined}
      data-status={fault ? 'invalid' : r ? 'ready' : 'working'}
      data-audio={pcm ? 'ready' : 'waiting'}
    >
      <WorkspaceBar
        space="workshop"
        deliver={deliver}
        notify={tell}
        help={() => modal('guide')}
        save={() => modal('save')}
        documentTools={
          <>
            {partsButton}
            <button className="gallery" onClick={() => modal('gallery')} title={tr('切换样例')}>
              <Mark name="list" />
              {tr('示例')}
              <Mark name="down" />
            </button>
            <button
              className="workname"
              title={tr('重命名')}
              onClick={() => {
                rename(projectName(s.title));
                modal('title');
              }}
            >
              <span title={projectName(s.title)}>{projectName(s.title)}</span>
              <Mark name="pen" />
            </button>
            <div className="ks-undo">
              <button title={tr('撤销 Ctrl+Z')} disabled={!active} onClick={() => undo()}>
                <Icon id="undo" />
              </button>
              <button
                className="redo"
                title={tr('重做 Ctrl+Y')}
                disabled={!future.length}
                onClick={() => undo(true)}
              >
                <Icon id="undo" />
              </button>
            </div>
          </>
        }
      >
        <button title={tr('新建空白')} onClick={() => load(blank())}>
          <Mark name="plus" />
          <span>{tr('新建')}</span>
        </button>
        <button title={tr('本地作品库')} className="library-button" onClick={library.open}>
          <Mark name="archive" />
          <span>{tr('作品库')}</span>
        </button>
      </WorkspaceBar>
      <div
        className={'stage ' + (light ? 'light ' : '') + (!free ? 'pure ' : '')}
        style={{
          background:
            mode === 'seal' ? paper.ink : mode === 'parts' ? paper.silk : paper[s.settings.style],
        }}
      >
        {compact && (
          <div className="wk-editbar">
            <button onClick={toCanvas}>
              <Mark name="down" />
              {tr('回到搭建')}
            </button>
            <button disabled={!active} aria-label={tr('撤销 Ctrl+Z')} onClick={() => undo()}>
              <Icon id="undo" />
            </button>
            <button
              className="redo"
              disabled={!future.length}
              aria-label={tr('重做 Ctrl+Y')}
              onClick={() => undo(true)}
            >
              <Icon id="undo" />
            </button>
          </div>
        )}
        <div className="stageTop">
          <div className="modes">
            {keys(modes).map((m) => (
              <button
                key={m}
                disabled={!s.pens.length && m !== 'parts'}
                className={mode === m ? 'chosen' : ''}
                onClick={() => showMode(m)}
              >
                {tr(modes[m])}
              </button>
            ))}
          </div>
          <div className="effects" aria-label={tr('轨迹显示')}>
            {keys(effects).map((k) => (
              <button
                key={k}
                disabled={!s.pens.length}
                data-effect={k}
                className={effect === k && mode !== 'seal' ? 'chosen' : ''}
                onClick={() => setEffect(k)}
              >
                {tr(effects[k])}
              </button>
            ))}
          </div>
          <div className="zoom">
            {mode !== 'seal' && (
              <CanvasView
                zoom={view.zoom}
                onZoom={(zoom) => camera({ ...view, zoom })}
                fit={s.parts.length ? fitting : undefined}
                editing={free ? { grid, snap, dots, magnet } : undefined}
              />
            )}
            <button
              className="view-focus"
              title={focus ? tr('退出专注') : tr('专注模式')}
              onClick={() => isolate(!focus)}
            >
              <Icon id={focus ? 'shrink' : 'expand'} />
              <span>{focus ? tr('退出专注') : tr('专注模式')}</span>
            </button>
          </div>
        </div>
        {free && (
          <nav>
            {keys(tools).map((k) => (
              <button
                key={k}
                title={k === 'pick' ? tr(hint[k][0]) : tr(partsGuide[k].role) + ' ' + tr(hint[k][0])}
                aria-pressed={tool === k && !marquee}
                data-tool={k}
                className={tool === k && !marquee ? 'chosen' : ''}
                onClick={() => pick(k)}
              >
                <Mark name={k} />
                {toolName(k)}
              </button>
            ))}
          </nav>
        )}
        <div className="space">
          <canvas ref={bg} />
          <canvas ref={growth} id="growth" style={{ visibility: streaming ? 'visible' : 'hidden' }} />
          <div ref={rubber} className="rubber" />
          <canvas
            id="drawing"
            aria-label={tr('运动机构画布')}
            aria-describedby="wk-hint"
            ref={fg}
            style={{
              cursor: marquee || tool !== 'pick' ? 'crosshair' : mode === 'seal' ? 'default' : 'grab',
            }}
            onPointerDown={down}
            onPointerMove={move}
            onPointerLeave={() => {
              if (!drag.current && !stroke.current) {
                point.current = undefined;
                cursor.current = undefined;
              }
            }}
            onPointerUp={(e) => {
              if (!e.isPrimary) return;
              if (stroke.current) {
                finishStroke(e);
                return;
              }
              if (drag.current?.marquee) point.current = world(e).raw;
              up();
            }}
            onPointerCancel={(e) => {
              if (e.isPrimary) {
                finishStroke(e, true);
                up(true);
              }
            }}
            onLostPointerCapture={(e) => {
              if (e.isPrimary) {
                finishStroke(e, true);
                if (drag.current) up(true);
              }
            }}
            onWheel={(e) => {
              if (mode === 'seal' || drag.current || stroke.current) return;
              point.current = undefined;
              cursor.current = undefined;
              const b = e.currentTarget.getBoundingClientRect(),
                p = { x: e.clientX - b.left, y: e.clientY - b.top };
              camera((v) => {
                const next = {
                  ...v,
                  zoom: Math.min(6, Math.max(0.15, v.zoom * (e.deltaY > 0 ? 0.92 : 1 / 0.92))),
                };
                const a = projection(b.width, b.height, v).from(p),
                  q = projection(b.width, b.height, next).from(p);
                return { ...next, cx: v.cx + a.x - q.x, cy: v.cy + a.y - q.y };
              });
            }}
          />
          {showStart && (
            <div className="ghost">
              <strong>{tr('从一根旋臂开始')}</strong>
              <div className="wk-entry">
                <button data-start="arm" onClick={() => addArm('motor')}>
                  <Mark name="plus" />
                  {tr('放入旋臂')}
                </button>
                <button data-start="draw" onClick={() => pick('motor')}>
                  <Mark name="motor" />
                  {tr('自己画')}
                </button>
                {partsButton}
              </div>
              <span>{tr('或选一朵花，拆开看看')}</span>
              <FlowerStart
                start={(starter) => {
                  if (!load({ ...s, parts: starter.parts, pens: starter.pens })) return;
                  select('C');
                  effectMode('still');
                }}
              />
            </div>
          )}
        </div>
        {group.length > 0 && free && (
          <div className="selectionBar">
            <b>
              {group.length} {tr('项')}
            </b>
            <button onClick={selectAssembly}>{tr('整组')}</button>
            <button onClick={copy}>{tr('复制')}</button>
            <button onClick={remove}>{tr('删除')}</button>
            <button title={tr('取消多选')} onClick={clearGroup}>
              <Icon id="close" />
            </button>
          </div>
        )}
        {fault && (
          <div role="alert" className="fault">
            {describe(fault)}
            <button onClick={() => undo()} disabled={!active}>
              {tr('撤销')}
            </button>
          </div>
        )}
        <div className={'hint' + (tool !== 'pick' ? ' wk-placing' : '')}>
          <span id="wk-hint" aria-live="polite">
            {free ? (
              tool !== 'pick' ? (
                <>
                  <button className="wk-explain-tool" onClick={() => explain(tool)} title={tr('看演示')}>
                    <b>
                      {toolName(tool)} {ids.length + 1}/{hint[tool].length}
                    </b>
                    <Icon id="help" />
                  </button>
                  {missing ? (
                    <button className="wk-task" onClick={prepare}>
                      {tr('先加一根旋臂')}
                    </button>
                  ) : (
                    <span className="wk-task">{tr(hint[tool][ids.length])}</span>
                  )}
                  {ids.length > 0 && (
                    <button className="wk-back" title={tr('上一步')} onClick={back}>
                      <Icon id="undo" />
                    </button>
                  )}
                  <button className="wk-cancel" title={tr('取消 Esc')} onClick={cancel}>
                    {tr('取消')}
                  </button>
                </>
              ) : (
                <>
                  <button
                    className={marquee ? 'markBox' : ''}
                    data-option="box"
                    title={tr('框选 B')}
                    onClick={boxTool}
                  >
                    <Mark name="box" />
                    {tr('框选')}
                  </button>
                  {chosen && !marquee && !group.length ? (
                    <>
                      <button className="wk-edit" onClick={openEditor}>
                        {tr('编辑')} {tr(names[chosen.kind])} {chosen.id}
                        <Mark name="down" />
                      </button>
                      <button
                        className="wk-stage-copy"
                        onClick={copy}
                        title={tr('复制部件') + ' · Ctrl+D'}
                      >
                        <Mark name="copy" />
                        {tr('复制')}
                      </button>
                      <button
                        className="wk-stage-delete"
                        onClick={remove}
                        title={tr('删除部件') + ' · Delete'}
                        aria-label={tr('删除') + ' ' + tr(names[chosen.kind]) + ' ' + chosen.id}
                      >
                        <Mark name="del" />
                        {tr('删除')}
                      </button>
                    </>
                  ) : (
                    <b>{marquee ? tr('框选') : toolName(tool)}</b>
                  )}
                  <span className="wk-pick-help">
                    {marquee
                      ? tr('拖出选框，选中轴与笔尖')
                      : group.length
                        ? tr('拖动已选定轴移动整组')
                        : tr('拖端点调整，拖空白处平移')}
                  </span>
                </>
              )
            ) : (
              <>
                <b>{mode === 'seal' ? tr('运动签名') : tr(styles[s.settings.style])}</b>
                {projectName(s.title)}
              </>
            )}
          </span>
          {quick && (
            <span className="wk-quick">
              <button data-quick="motor" onClick={() => addArm('motor', chosen.id)}>
                {tr(chosen.kind === 'fixed' || chosen.kind === 'socket' ? '接上旋臂' : '再接旋臂')}
              </button>
              {chosen.kind !== 'fixed' && chosen.kind !== 'socket' && (
                <button data-quick="pen" onClick={() => attachPen(chosen.id)}>
                  {tr('末端装笔')}
                </button>
              )}
            </span>
          )}
          <span className="pinTools">
            {comparison && <button onClick={revert}>{tr('恢复原稿')}</button>}
            <button
              className={comparison ? 'markBox' : ''}
              title={tr('将当前轨迹留作虚线对照')}
              disabled={!comparison && !ready}
              onClick={() => freeze(comparison ? undefined : r)}
            >
              <Mark name="checkpoint" />
              {comparison ? tr('移除对照') : tr('轨迹留底')}
            </button>
            <i>
              {preview
                ? tr('预览')
                : !r && !fault
                  ? tr('计算中…')
                  : dynamic
                    ? tr('单次 · 16 s')
                    : tr('循环 · 16 s')}
            </i>
          </span>
        </div>
      </div>
      <footer>
        <button
          title={tr('回到起点')}
          onClick={() => {
            transport.seek(0);
            playerChange();
          }}
        >
          <Icon id="back" />
        </button>
        <button
          className="run"
          disabled={!!fault || !s.parts.length}
          title={transport.playing ? tr('暂停') : transport.time() >= 16 ? tr('重播') : tr('播放')}
          onClick={toggle}
        >
          <Icon id={transport.playing ? 'pause' : transport.time() >= 16 ? 'reset' : 'play'} />
          <span>
            {transport.playing ? tr('暂停') : transport.time() >= 16 ? tr('重播') : tr('播放')}
          </span>
        </button>
        <SoundButton
          player={transport}
          title={tr(transport.sound ? '关闭声音' : '开启声音')}
          onEnable={explainSilence}
        />
        <div className="clock">
          <b ref={elapsed}>00.00</b> / 16 s
        </div>
        <div
          className="timeline"
          title={tr('点击或拖动定位')}
          role="slider"
          ref={scrubber}
          tabIndex={0}
          aria-label={tr('定位时间')}
          aria-valuemin={0}
          aria-valuemax={16}
          onKeyDown={(e) => {
            const t = transport.time(),
              delta = e.shiftKey ? 1 : 0.1;
            const times: Record<string, number> = {
              ArrowLeft: t - delta,
              ArrowDown: t - delta,
              ArrowRight: t + delta,
              ArrowUp: t + delta,
              Home: 0,
              End: 16,
            };
            if (Object.hasOwn(times, e.key)) {
              e.preventDefault();
              seek(times[e.key]);
            }
          }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            seek(
              (16 * (e.clientX - e.currentTarget.getBoundingClientRect().left)) /
                e.currentTarget.clientWidth,
            );
          }}
          onPointerMove={(e) => {
            if (e.currentTarget.hasPointerCapture(e.pointerId))
              seek(
                (16 * (e.clientX - e.currentTarget.getBoundingClientRect().left)) /
                  e.currentTarget.clientWidth,
              );
          }}
        >
          <svg width="100%" height="100%" viewBox="0 0 1000 70" preserveAspectRatio="none">
            {r?.score.notes.map((n, i) => (
              <rect
                key={i}
                x={n.t * 62.5}
                y={Math.max(1, 68 - (n.midi - 26) * 0.93)}
                width={Math.max(3, n.duration * 37)}
                height={n.partner ? 5 : 3.5}
                rx={2}
                fill={n.partner ? '#faffff' : hues[s.pens.find((x) => x.id === n.pen)!.color]}
                opacity={0.46 + 0.52 * n.velocity}
              />
            ))}
          </svg>
          <span ref={indicator} />
        </div>
        <button
          className="rate"
          title={tr('播放倍率，会同时改变音高')}
          onClick={() => {
            transport.rate();
            playerChange();
          }}
        >
          {transport.speed}×
        </button>
      </footer>
      <aside>
        <div className="tabs">
          {sections.map((x, i) => (
            <button key={x} onClick={() => changeTab(i)} className={tab === i ? 'chosen' : ''}>
              {tr(x)}
            </button>
          ))}
        </div>
        <button className="wk-return" onClick={toCanvas}>
          <Mark name="down" />
          {tr('回到画布')}
        </button>
        <div className="scroll" ref={scroll}>
          {tool !== 'pick' ? (
            <Builder
              scene={current}
              {...{ tool, ids, back, cancel, addArm, prepare, explain }}
              anchor={(id) => {
                pickAnchor(id);
                toCanvas();
              }}
              mount={(id, u) => {
                const item: Item =
                  tool === 'pen'
                    ? pen(fresh(current, 'P'), id, current.pens.length, u)
                    : { id: fresh(current), kind: 'socket', on: id, arm: 0, along: u, offset: 0 };
                if (completed({ op: 'add', item })) toCanvas();
              }}
            />
          ) : (
            <Editor
              attachPen={attachPen}
              addArm={addArm}
              preview={scrubPart}
              explain={explain}
              selectAssembly={selectAssembly}
              toggleGroup={() => (group.length ? clearGroup() : multi(selection, true))}
              {...{
                s: drag.current ? s : current,
                r: media?.result,
                selected,
                tab,
                choose,
                send,
                remove,
                copy,
                seek,
                pick,
                join,
                group,
                contrast,
                original: comparison,
              }}
            />
          )}
        </div>
        <div className="line">
          <span className={fault ? 'bad' : !r ? 'pending' : ''} />
          {preview
            ? sketch?.error
              ? tr('预览失败')
              : tr('预览中，松开应用')
            : fault
              ? tr('装配失败')
              : !r
                ? tr('检查中')
                : s.parts.length
                  ? tr('已检查 16 秒')
                  : tr('等待搭建')}
          <button
            className={'local-state ' + (library.warning ? 'warning' : '')}
            title={tr(library.detail)}
            onClick={library.open}
          >
            {tr(library.status)}
          </button>
        </div>
      </aside>
      <Library library={library} />
      {layer === 'parts' && (
        <PartGuide
          initial={demo}
          building={tool !== 'pick' && !showStart}
          pending={!!ids.length}
          close={() => closeGuide()}
          start={closeGuide}
        />
      )}
      {layer === 'delete' && (
        <RemovalDialog
          scene={current}
          ids={selection}
          close={() => modal(null)}
          confirm={commitRemoval}
        />
      )}
      {layer && layer !== 'delete' && layer !== 'parts' && (
        <div
          className="shade"
          onPointerDown={(e) => {
            if (e.target === e.currentTarget) modal(null);
          }}
        >
          <div className="dialog" role="dialog" aria-modal="true">
            <h2>
              {
                {
                  guide: tr('快速指南'),
                  save: tr('保存与导出'),
                  gallery: tr('实验作品'),
                  title: tr('作品名称'),
                  new: tr('新建'),
                }[layer]
              }
              <button title={tr('关闭')} onClick={() => modal(null)}>
                <Icon id="close" />
              </button>
            </h2>
            {layer === 'title' && (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (send({ op: 'title', title: title.trim() })) modal(null);
                }}
              >
                <input value={title} autoFocus maxLength={36} onChange={(e) => rename(e.target.value)} />
                <button className="primary">{tr('保存')}</button>
              </form>
            )}
            {layer === 'gallery' && (
              <>
                <div className="galleryList">
                  {[...labCatalog, ...catalog].map(([id, name, text]) => (
                    <button key={id} onClick={() => load(example(id))}>
                      <GalleryPic id={id} />
                      <span>
                        <strong>{tr(name)}</strong>
                        {tr(text)}
                      </span>
                    </button>
                  ))}
                </div>
                <button className="primary" onClick={() => load(blank())}>
                  <Mark name="plus" />
                  {tr('空白画布')}
                </button>
              </>
            )}
            {layer === 'guide' && (
              <article>
                <button className="primary" aria-haspopup="dialog" onClick={showParts}>
                  <Icon id="book" />
                  {tr('认识部件')}
                </button>
                <h3>{tr('01　从一根旋臂开始')}</h3>
                <p>
                  {tr(
                    '点「新建」和「放入旋臂」。想画花，就「再接旋臂」，然后「末端装笔」。按播放看它转动。选「自己画」可以在空白处直接拖出旋臂。',
                  )}
                </p>
                <h3>{tr('02　约束和修改')}</h3>
                <p>
                  {tr(
                    '双杆依次点两根轴和一个铰接点。滑轨依次点驱动轴和滑块位置。齿轮点主动轮曲柄末端，再点安装方向。用杆轴在杆上引出新机构。电机和齿轮须在 16 秒走完整圈。',
                  )}
                </p>
                <p>
                  {tr(
                    '点「视图」调整缩放、网格和智能吸附。也可以用滚轮缩放，按 F 适应画布。选中部件后，可以在数值框里输入参数，回车提交。',
                  )}
                </p>
                <p>{tr('用「选择」拖动端点，按住 Shift 对齐 5 mm 网格。双杆若锁死，试试加长两杆。')}</p>
                <h3>{tr('03　观察真实摆动')}</h3>
                <p>
                  {tr(
                    '选摆锤或弹簧，点支点和释放位置。点画笔装在摆杆或弹簧上，按空格运行。动力学只算 16 秒，按 R 从头重播。选「生长」看落笔过程，选「残影」只留最近的一段。',
                  )}
                </p>
                <p>
                  {tr(
                    '按 B 框选，或按住 Ctrl 逐个点选。G 选中整组，拖动定轴移动整组，Ctrl + D 复制。点「轨迹留底」保留虚线，再改阻尼比较。吸附开启时，新建位置对齐 5 mm 网格，笔可吸附到四分点。',
                  )}
                </p>
                <h3>{tr('04　保存一件作品')}</h3>
                <p>
                  {tr(
                    '导出「工程」保留机构和媒介设置。「操作记录」保留最近 80 步，导入后可逐步撤销、重做。载入记录会替换当前历史。编辑自动保存到此浏览器，作品库可保留命名快照。重要作品请另行导出。',
                  )}
                </p>
                <p>
                  {tr(
                    '「作品」「签名」切换视图。按 Esc 取消工具或退出专注。Ctrl + Z 撤销，Ctrl + Y 重做。所有计算都在本机进行。',
                  )}
                </p>
              </article>
            )}
            {layer === 'save' && (
              <div className="downloads">
                {save('.json', tr('工程'), () => current)}
                {save('-history.json', tr('操作记录'), () => log)}
                {save(
                  '-print.svg',
                  tr('图版 · ') + tr(styles[s.settings.style]),
                  () => print(r!),
                  !ready,
                )}
                {save(
                  '-seal.svg',
                  tr('运动签名'),
                  () => monogram(r!),
                  !ready || r?.readings.every((a) => a.stationary),
                )}
                {save(
                  '.wav',
                  ready && !pcm ? tr('合成中…') : tr('立体声录音'),
                  () => KMusic.wav(pcm!),
                  !ready || !pcm,
                )}
                {save('-score.json', tr('事件乐谱'), () => r?.score, !ready)}
                {save('-samples.json', tr('运动采样'), () => raw(r!), !ready)}
                {save('-analysis.json', tr('分析报告'), () => reports(r!), !ready)}
                <p>
                  {tr(
                    '重新编辑请保留工程或操作记录。图版和签名可无损缩放。录音为 16 秒、32 kHz、16 位。',
                  )}
                </p>
              </div>
            )}
          </div>
        </div>
      )}
      {recovery &&
        log.actions.at(-1) === recovery.action &&
        !layer &&
        !library.visible &&
        !notice &&
        tool === 'pick' &&
        !preview && (
          <div className="wk-undo-delete" role="status">
            <span>
              {tr('已删除')}{' '}
              {recovery.gone.length === 1
                ? tr(names[recovery.gone[0].kind]) + ' ' + recovery.gone[0].id
                : recovery.gone.length + ' ' + tr('个部件')}
            </span>
            <button onClick={() => undo()}>
              <Icon id="undo" />
              {tr('撤销')}
            </button>
            <button onClick={() => recover(undefined)} title={tr('关闭')}>
              <Icon id="close" />
            </button>
          </div>
        )}
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
    </main>
  );
}
