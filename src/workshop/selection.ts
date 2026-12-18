import {
  apply,
  deps,
  descendants,
  lookup,
  fresh,
  partsOf,
  validate,
  type Action,
  type Item,
  type Scene,
} from './model';
export function assembly(s: Scene, selection: string[]) {
  const seen = new Set(selection);
  const all = partsOf(s);
  for (let i = 0; i < all.length; i++) {
    const previous = seen.size;
    for (const p of all) {
      const refs = deps(p);
      if (seen.has(p.id) || refs.some((id) => seen.has(id))) {
        seen.add(p.id);
        refs.forEach((id) => seen.add(id));
      }
    }
    if (previous === seen.size) break;
  }
  return all.filter((p) => seen.has(p.id)).map((p) => p.id);
}
export function translate(s: Scene, selection: string[], dx: number, dy: number): Action {
  const moved = s.parts.filter(
    (p) => selection.includes(p.id) && (p.kind === 'fixed' || p.kind === 'rail'),
  );
  if (!moved.length) throw Error('移动需要包含定轴或导轨，请先选「整组」。');
  const scene = validate({
    ...s,
    parts: s.parts.map((p) =>
      moved.includes(p) && (p.kind === 'fixed' || p.kind === 'rail')
        ? { ...p, x: p.x + dx, y: p.y + dy }
        : p,
    ),
  });
  return { op: 'load', scene };
}
export function duplicate(s: Scene, selection: string[]) {
  const mapping = new Map<string, string>();
  const all = partsOf(s).filter((p) => selection.includes(p.id));
  let next = s;
  for (const p of all) {
    const id = fresh(next, p.kind === 'pen' ? 'P' : 'N');
    mapping.set(p.id, id);
    const q = { ...p, id } as Item;
    for (const name of ['at', 'on', 'drive', 'a', 'b']) {
      const field = q as unknown as Record<string, string>;
      if (Object.hasOwn(q, name)) field[name] = mapping.get(field[name]) ?? field[name];
    }
    if (q.kind === 'fixed' || q.kind === 'rail') {
      q.x += 20;
      q.y -= 15;
    }
    if (q.kind === 'pen') q.color = (q.color + 2) % 6;
    if (q.kind === 'motor' && !mapping.has(p.kind === 'motor' ? p.at : ''))
      q.phase = (q.phase + 60) % 360;
    if (q.kind === 'pendulum' && !mapping.has(p.kind === 'pendulum' ? p.at : ''))
      q.angle = (q.angle + 22) % 360;
    next = apply(next, { op: 'add', item: q });
  }
  return { ids: Array.from(mapping.values()), action: { op: 'load', scene: next } as Action };
}
export const affected = (s: Scene, ids: string[]) =>
  new Set(ids.flatMap((id) => Array.from(descendants(s, id))));
export function removeSelected(s: Scene, ids: string[]): Action {
  const gone = affected(s, ids);
  const remaining = (p: Item) => !gone.has(p.id);
  return {
    op: 'load',
    scene: validate({ ...s, parts: s.parts.filter(remaining), pens: s.pens.filter(remaining) }),
  };
}

// A single arm may be bypassed when every downstream attachment can be
// carried by the previous tip. Avoid silently changing a linkage, a gear
// train, or the support of any dynamic body.
export function reconnectAfterRemoval(s: Scene, id: string) {
  const n = lookup(s, id);
  if (!n || !(n.kind === 'motor' || n.kind === 'pendulum' || n.kind === 'spring')) return;
  const parent = lookup(s, n.at);
  if (!parent || parent.kind === 'pen') return;
  const branch = descendants(s, id);
  const children = partsOf(s).filter((v) => branch.has(v.id) && v.id !== id);
  if (!children.length || children.some((v) => v.kind !== 'motor' && v.kind !== 'pen')) return;
  const direct = children.filter((v) => deps(v).includes(id));
  if ((parent.kind === 'fixed' || parent.kind === 'socket') && direct.some((v) => v.kind === 'pen'))
    return;
  const scene: Scene = {
    ...s,
    parts: s.parts
      .filter((v) => v.id !== id)
      .map((v) => (v.kind === 'motor' && v.at === id ? { ...v, at: parent.id } : v)),
    pens: s.pens.map((v) => (v.on === id ? { ...v, on: parent.id, arm: 0 } : v)),
  };
  return { parent, direct, scene: validate(scene) };
}
