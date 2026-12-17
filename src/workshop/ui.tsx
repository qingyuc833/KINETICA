import { useText, useMessage, useProjectName } from '../language';
import { useState, useRef, useEffect, useLayoutEffect, useMemo, type PointerEvent as Ev } from 'react';
import { Icon } from '../icons';
import { WorkspaceBar, type Inbox } from '../shell';
import { KMusic, type PCM } from '../music';
import { Transport, useAudio } from './player';
import {
  type Action,
  type Log,
  type Item,
  type Scene,
  apply,
  replay,
  lookup,
  fresh,
  descendants,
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
type Layer = 'guide' | 'save' | 'gallery' | 'delete' | 'title' | 'new' | null;
type Drag = {
  group?: string[];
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
    [ids, steps] = useState<string[]>([]);
  const [effect, effectMode] = useState<keyof typeof effects>(transport.playing ? 'grow' : 'still');
  const [group, selectGroup] = useState<string[]>([]),
    [marquee, boxing] = useState(false),
    [snap, magnet] = useState(true);
  const [comparison, freeze] = useState<Study>();
  const [hover, hovered] = useState<string>('');
  const [view, camera] = useState(initial),
    [grid, dots] = useState(true),
    [focus, isolate] = useState(false);
  const [layer, modal] = useState<Layer>(null),
    [title, rename] = useState(''),
    [tick, refresh] = useState(0);
  const [revision, resize] = useState(0);
  const playerChange = () => refresh((i) => i + 1);
  useAudio(transport, playerChange);
  const drag = useRef<Drag>(undefined),
    point = useRef<XY>(undefined),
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
  function multi(list: string[]) {
    if (!list.length) {
      clearGroup();
      select('');
      return;
    }
    pick('pick');
    panel(0);
    select(list[0]);
    selectGroup(list.length > 1 ? list : []);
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
    effectMode(key);
    if (key !== 'still' && mode === 'seal') showMode('art');
    if (key !== 'still' && (!transport.playing || transport.time() >= 16)) {
      transport.seek(0);
      if (!transport.playing) transport.toggle();
      playerChange();
    }
  }
  const pick = (t: Tool) => {
    steps([]);
    point.current = undefined;
    setTool(t);
    hovered('');
    boxing(false);
    if (t !== 'pick') selectGroup([]);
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
      multi(selection.includes(id) ? selection.filter((x) => x !== id) : [...selection, id]);
      return;
    }
    clearGroup();
    select(id);
    pick('pick');
    if (lookup(s, id)?.kind !== 'pen' || tab === 2) panel(0);
    scroll.current?.scrollTo(0, 0);
  }
  function changeTab(n: number) {
    if (n !== 0) clearGroup();
    panel(n);
    if ((n === 1 || n === 3) && s.pens.length && lookup(s, selected)?.kind !== 'pen')
      select(s.pens[0].id);
    if (n === 1 && mode === 'parts' && s.pens.length) showMode('both');
    scroll.current?.scrollTo(0, 0);
  }
  function resetMedia() {
    seq.current++;
    render(undefined);
    audio(undefined);
    transport.use();
    fail('');
    tell('');
  }
  function send(a: Action) {
    try {
      const next = apply(current, a);
      if (hasDynamics(next) && a.op === 'set' && isDynamic(lookup(next, a.id)!)) {
        const start = transport.playing;
        transport.seek(0);
        if (!start) playerChange();
        needFit.current = true;
      }
      let { initial, actions } = log;
      while (
        actions.length >= 80 ||
        new TextEncoder().encode(JSON.stringify({ ...log, initial, actions: [...actions, a] })).length >
          262144
      ) {
        initial = apply(initial, actions[0]);
        actions = actions.slice(1);
      }
      if (a.op === 'load' && a.scene.parts.length && a.scene.pens.length === 0) display('parts');
      if (!next.pens.length && (mode === 'art' || mode === 'seal')) display('parts');
      if (a.op === 'delete') select(next.parts.at(-1)?.id ?? '');
      if (a.op === 'add') choose(a.item.id);
      if (a.op === 'style' && a.patch.style && mode === 'parts' && s.pens.length) display('both');
      history({ ...log, initial, actions: [...actions, a] });
      redo([]);
      resetMedia();
      return true;
    } catch (e) {
      tell(describe(msg(e)));
      return false;
    }
  }
  function undo(forward = false) {
    const a = forward ? future[0] : log.actions.at(-1);
    if (!a) return;
    clearGroup();
    const actions = forward ? [...log.actions, a] : log.actions.slice(0, -1),
      next = replay({ ...log, actions });
    redo(forward ? future.slice(1) : [a, ...future]);
    history({ ...log, actions });
    if (a.op === 'load') {
      needFit.current = true;
      display(next.pens.length ? 'both' : 'parts');
      camera(initial());
    }
    if (!next.pens.length) display('parts');
    select(lookup(next, selected)?.id ?? partsOf(next).at(-1)?.id ?? '');
    pick('pick');
    resetMedia();
  }
  function load(scene: Scene, imported?: Log) {
    if (imported) {
      history(imported);
      redo([]);
      resetMedia();
    } else if (!send({ op: 'load', scene })) return false;
    clearGroup();
    freeze(undefined);
    modal(null);
    panel(0);
    pick(scene.parts.length ? 'pick' : 'motor');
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
    if (group.length) {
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
  function remove() {
    if (!lookup(s, selected)) return;
    if (group.length || descendants(s, selected).size > 1) modal('delete');
    else send({ op: 'delete', id: selected });
  }
  function showMode(m: Mode) {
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
  function zoom(factor: number) {
    camera((v) => ({ ...v, zoom: Math.min(6, Math.max(0.15, v.zoom * factor)) }));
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
    backdrop(c, mode, r, view, grid, img?.source === src ? img?.pic : undefined, streaming);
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
  }, [img, mode, r, view, grid, revision, src, streaming, comparison]);
  useLayoutEffect(() => {
    const at = compile(s),
      node = document.querySelector('#position'),
      power = document.querySelector('#power-line'),
      energy = document.querySelector<HTMLOutputElement>('#joules');
    let id = 0,
      last = NaN,
      previous: XY | undefined;
    function draw() {
      const t = transport.time();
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
        state = partial(s, t);
      }
      if (streaming && growth.current) drawGrowth(growth.current, r, view, t, effect, mode);
      live(
        fg.current!,
        s,
        state,
        mode,
        r,
        t,
        view,
        group.length ? group : selected,
        ids,
        tool === 'pick' ? undefined : point.current,
      );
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
  }, [s, mode, r, view, selected, ids, tool, tab, revision, tick, effect, streaming, group, tr]);
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (library.visible) return;
      if (e.key === 'Escape') {
        if (layer) modal(null);
        else if (drag.current) up(true);
        else if (tool !== 'pick' || marquee) pick('pick');
        else if (group.length) clearGroup();
        else isolate(false);
        return;
      }
      if (layer || /INPUT|SELECT|TEXTAREA/.test((e.target as HTMLElement)?.tagName) || drag.current)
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
      if (k === ' ' && !(e.target instanceof HTMLButtonElement)) {
        e.preventDefault();
        toggle();
      }
      if (k === 'b') boxTool();
      if (k === 'g') selectAssembly();
      if (k === 'v') pick('pick');
      if (k === 'p') pick('pen');
      if (k === 'r') {
        transport.seek(0);
        if (!transport.playing && !fault && s.parts.length) transport.toggle();
        playerChange();
      }
      if (k === 'delete') remove();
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
      radius: (snap ? 19 : 10) / scale,
      scale,
    };
  }
  function down(e: Ev<HTMLCanvasElement>) {
    if (e.button !== 0 || mode === 'seal') return;
    const { p, raw, radius } = world(e),
      t = transport.time(),
      state = partial(current, t);
    const hit = free ? near(current, state, raw, radius, tool) : undefined;
    if (tool === 'pick') {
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
        if (group.length && group.includes(item.id)) {
          if (transport.playing) seek(t);
          drag.current = { t, state, view, x: e.clientX, y: e.clientY, group };
          return;
        }
        choose(item.id);
        if (hit && isDynamic(hit) && t > 0) {
          seek(0);
          tell(tr('已回到起点。拖动末端设置释放位置。'));
          return;
        }
        if (transport.playing) seek(t);
        if (!hit) return;
      } else if (free) clearGroup();
      drag.current = { item: hit, t, state, view, x: e.clientX, y: e.clientY };
      return;
    }
    try {
      const count =
        tool === 'joint' ? 2 : ['gear', 'rail', 'motor', 'spring', 'pendulum'].includes(tool) ? 1 : 0;
      if (ids.length < count) {
        if (!hit && ['motor', 'spring', 'pendulum'].includes(tool)) {
          const id = fresh(current);
          if (send({ op: 'add', item: { kind: 'fixed', x: p.x, y: p.y, id } })) {
            setTool(tool);
            steps([id]);
          }
          return;
        }
        if (!hit || ids.includes(hit.id))
          throw Error(
            tool === 'gear' ? tr('请选择电机或齿轮的曲柄末端。') : tr('请选择另一根已存在的轴。'),
          );
        steps([...ids, hit.id]);
        tell('');
        return;
      }
      if (ids.some((x) => !state[x])) {
        steps([]);
        throw Error(tr('轴已失效，请重新选择。'));
      }
      let target = p;
      if ((tool === 'pen' || tool === 'socket') && snap) {
        const part = bar(current, state, raw, radius);
        if (part) {
          const host = state[part.on],
            q = host.tip,
            b = part.arm ? host.other! : host.base;
          const v = [0, 0.25, 0.5, 0.75, 1].find(
            (v) => Math.abs(v - part.u) * Math.hypot(q.x - b.x, q.y - b.y) < radius * 0.53,
          );
          if (v !== undefined) target = { x: b.x + (q.x - b.x) * v, y: b.y + (q.y - b.y) * v };
          else target = raw;
        }
      }
      const a = buildPart(current, state, tool, ids, target, t, radius);
      if (send(a)) {
        if (tool === 'pen') {
          display('both');
          panel(1);
          needFit.current = true;
        } else panel(0);
      }
    } catch (e) {
      tell(describe(msg(e)));
    }
  }
  function move(e: Ev<HTMLCanvasElement>) {
    const d = drag.current,
      { p, raw, scale, radius } = world(e, d?.view);
    point.current = p;
    if (!d) {
      if (tool !== 'pick' && snap) {
        const state = partial(current, transport.time());
        const item = near(current, state, raw, radius, tool);
        let tag = '';
        if (tool === 'pen' || tool === 'socket') {
          const part = bar(current, state, raw, radius);
          if (part) {
            const host = state[part.on],
              q = host.tip,
              b = part.arm ? host.other! : host.base;
            const v =
              [0, 0.25, 0.5, 0.75, 1].find(
                (v) => Math.abs(v - part.u) * Math.hypot(q.x - b.x, q.y - b.y) < radius * 0.53,
              ) ?? part.u;
            tag = part.on + ' · ' + Math.round(v * 100) + '%';
            point.current = { x: b.x + (q.x - b.x) * v, y: b.y + (q.y - b.y) * v };
          }
        } else if (item && ids.length < hint[tool].length - 1 && !ids.includes(item.id)) {
          point.current = position(state, item);
          tag = item.id;
        }
        hovered(tag);
      }
      return;
    }
    const dx = e.clientX - d.x,
      dy = e.clientY - d.y;
    if (Math.hypot(dx, dy) < 2 && !d.action) return;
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
      try {
        const step = (v: number) => (e.shiftKey ? Math.round(v / 5) * 5 : round(v));
        const a = translate(current, d.group, step(dx / scale), step(-dy / scale));
        draft(apply(current, a));
        d.action = a;
        tell('');
      } catch (e) {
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
      tell(describe(msg(e)));
    }
  }
  function up(cancel = false) {
    const d = drag.current,
      action = d?.action;
    drag.current = undefined;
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
  const fitting = () => {
    needFit.current = true;
    resize((i) => i + 1);
  };
  const active = !!log.actions.length;
  return (
    <main
      className={focus ? 'focus' : ''}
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
            {free && (
              <button
                title={tr('智能吸附')}
                className={snap ? 'on' : ''}
                aria-pressed={snap}
                onClick={() => magnet(!snap)}
              >
                <Mark name="magnet" />
              </button>
            )}
            {free && (
              <button
                data-option="grid"
                title={tr('网格')}
                className={grid ? 'on' : ''}
                onClick={() => dots(!grid)}
              >
                <Mark name="grid" />
              </button>
            )}
            {mode !== 'seal' && (
              <>
                <button data-option="out" title={tr('缩小')} onClick={() => zoom(0.85)}>
                  <Mark name="minus" />
                </button>
                <button
                  className="pct"
                  title={tr('还原缩放')}
                  onClick={() => camera({ ...view, zoom: 1 })}
                >
                  {Math.round(view.zoom * 100)}%
                </button>
                <button data-option="in" title={tr('放大')} onClick={() => zoom(1 / 0.85)}>
                  <Mark name="plus" />
                </button>
                <button title={tr('适应画布 F')} onClick={fitting}>
                  <Mark name="fit" />
                </button>
              </>
            )}
            <button title={focus ? tr('退出专注') : tr('专注模式')} onClick={() => isolate(!focus)}>
              <Icon id={focus ? 'shrink' : 'expand'} />
            </button>
          </div>
        </div>
        {free && (
          <nav>
            {keys(tools).map((k) => (
              <button
                key={k}
                title={tr(hint[k][0])}
                data-tool={k}
                className={tool === k && !marquee ? 'chosen' : ''}
                onClick={() => pick(k)}
              >
                <Mark name={k} />
                {tr(tools[k])}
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
            ref={fg}
            style={{
              cursor: marquee || tool !== 'pick' ? 'crosshair' : mode === 'seal' ? 'default' : 'grab',
            }}
            onPointerDown={down}
            onPointerMove={move}
            onPointerLeave={() => {
              if (!drag.current) {
                point.current = undefined;
                hovered('');
              }
            }}
            onPointerUp={(e) => {
              if (drag.current?.marquee) point.current = world(e).raw;
              up();
            }}
            onPointerCancel={() => up(true)}
            onWheel={(e) => {
              if (mode === 'seal' || drag.current) return;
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
          {!s.parts.length && (
            <div className="ghost">
              <Mark name="motor" />
              <strong>{tr('在这里，放下第一根轴')}</strong>
              <span>{tr('选择电机工具，依次点击轴心和曲柄末端')}</span>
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
        <div className="hint">
          <span>
            {free ? (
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
                <b>{hover ? tr('吸附 ') + hover : marquee ? tr('框选') : tr(tools[tool])}</b>
                {marquee
                  ? tr('拖出选框，选中轴与笔尖')
                  : group.length
                    ? tr('拖动已选定轴移动整组')
                    : tool === 'pick'
                      ? tr('拖动轴或笔尖 · G 选整组 · F 适应')
                      : tr(hint[tool][ids.length] ?? hint[tool][0])}
                {tool !== 'pick' && <button onClick={() => pick('pick')}>{tr('取消 Esc')}</button>}
              </>
            ) : (
              <>
                <b>{mode === 'seal' ? tr('运动签名') : tr(styles[s.settings.style])}</b>
                {projectName(s.title)}
              </>
            )}
          </span>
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
            <i>{!r && !fault ? tr('计算中…') : dynamic ? tr('单次 · 16 s') : tr('循环 · 16 s')}</i>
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
        <button
          title={transport.sound ? tr('关闭声音') : tr('开启声音')}
          className="ks-sound"
          aria-pressed={transport.sound}
          data-audio-state={transport.sound ? 'on' : transport.waitingForAudio ? 'waiting' : 'muted'}
          disabled={!ready}
          onClick={() => {
            pick('pick');
            try {
              transport.mute();
            } catch {
              tell(tr('当前浏览器未允许播放声音。'));
            }
            playerChange();
          }}
        >
          <Icon id={transport.sound ? 'on' : 'off'} />
          <span>
            {transport.sound
              ? tr('声音已开')
              : transport.waitingForAudio
                ? tr('点击开启声音')
                : tr('已静音')}
          </span>
        </button>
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
        <div className="scroll" ref={scroll}>
          <Editor
            {...{
              s,
              r,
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
        </div>
        <div className="line">
          <span className={fault ? 'bad' : !r ? 'pending' : ''} />
          {fault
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
      {layer && (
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
                  delete: tr('一并删除关联部件？'),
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
            {layer === 'delete' && (
              <>
                <p>
                  {tr('会移除')} {Array.from(affected(s, selection)).join(tr('、'))}
                  {tr('。删除后可以撤销。')}
                </p>
                <button
                  className="primary"
                  onClick={() => {
                    if (group.length) {
                      send(removeSelected(s, group));
                      select('');
                      clearGroup();
                    } else send({ op: 'delete', id: selected });
                    modal(null);
                  }}
                >
                  {tr('确认删除')}
                </button>
              </>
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
                <h3>{tr('01　从一根旋臂开始')}</h3>
                <p>
                  {tr(
                    '新建后点一下画布确定轴心，再点一次设曲柄长度。再选电机，点曲柄末端串联第二根旋臂。选画笔，点在杆上。按空格播放，点扬声器听合奏。',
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
                    '选择工具可拖动端点，按住 Shift 对齐 5 mm 网格。滚轮缩放，F 适应画面。右侧数值框可直接输入，回车提交。双杆若锁死，试试加长两杆。',
                  )}
                </p>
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
      {notice && (
        <div className="toast" role="status">
          {notice}
        </div>
      )}
    </main>
  );
}
