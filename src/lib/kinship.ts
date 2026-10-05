import type { Family, Relation, Summary } from './types';
type Witness = { distance: number; path: string[]; adoptive: boolean; unspecified: boolean };
export class Kinship {
  people: Map<string, Family['people'][number]>;
  parents = new Map<string, Family['parents']>();
  cache = new Map<string, Map<string, Witness[]>>();
  constructor(public family: Family) {
    this.people = new Map(family.people.filter((p) => !p.archived).map((p) => [p.id, p]));
    for (const e of family.parents)
      if (this.people.has(e.parent) && this.people.has(e.child) && e.type !== 'guardian')
        this.parents.set(e.child, [...(this.parents.get(e.child) || []), e]);
  }
  ancestors(id: string) {
    const cached = this.cache.get(id);
    if (cached) return cached;
    const map = new Map<string, Witness[]>([
      [id, [{ distance: 0, path: [id], adoptive: false, unspecified: false }]],
    ]);
    const queue = [{ id, w: map.get(id)![0] }];
    for (let i = 0; i < queue.length && i < 100000; i++) {
      const { id: cur, w } = queue[i];
      for (const e of this.parents.get(cur) || []) {
        if (w.path.includes(e.parent)) continue;
        const next = {
          distance: w.distance + 1,
          path: [...w.path, e.parent],
          adoptive: w.adoptive || e.type === 'adoptive',
          unspecified: w.unspecified || e.type === 'unspecified',
        };
        const known = map.get(e.parent) || [];
        if (
          known.length >= 8 ||
          known.some(
            (k) =>
              k.distance === next.distance &&
              k.adoptive === next.adoptive &&
              k.unspecified === next.unspecified,
          )
        )
          continue;
        map.set(e.parent, [...known, next]);
        queue.push({ id: e.parent, w: next });
      }
    }
    this.cache.set(id, map);
    return map;
  }
  relate(a: string, b: string): Relation {
    const none: Relation = {
      label: 'Belum ditemukan hubungan',
      level: null,
      levels: [],
      path: [],
      steps: [],
      basis: 'Data keluarga yang tersedia',
      incomplete: false,
    };
    if (!this.people.has(a) || !this.people.has(b)) return none;
    if (a === b) return { ...none, label: 'Orang acuan', level: 0, levels: [0], path: [a] };
    const aa = this.ancestors(a),
      bb = this.ancestors(b);
    const candidates: {
      da: number;
      db: number;
      path: string[];
      adoptive: boolean;
      unspecified: boolean;
    }[] = [];
    for (const [id, aws] of aa) {
      for (const aw of aws)
        for (const bw of bb.get(id) || []) {
          // A witness must turn at a common ancestor without retracing a shared leg.
          if (aw.path.slice(0, -1).some((x) => bw.path.slice(0, -1).includes(x))) continue;
          candidates.push({
            da: aw.distance,
            db: bw.distance,
            path: [...aw.path, ...bw.path.slice(0, -1).reverse()],
            adoptive: aw.adoptive || bw.adoptive,
            unspecified: aw.unspecified || bw.unspecified,
          });
        }
    }
    candidates.sort(
      (x, y) =>
        Number(x.adoptive) - Number(y.adoptive) ||
        x.da + x.db - (y.da + y.db) ||
        x.path.join().localeCompare(y.path.join()),
    );
    if (candidates.length) {
      const c = candidates[0],
        levels = [...new Set(candidates.map((x) => x.da - x.db))].sort((x, y) => y - x);
      const g = this.people.get(b)!.gender;
      const gender = (male: string, female: string, neutral: string) =>
        g === 'male' ? male : g === 'female' ? female : neutral;
      let label = 'Kerabat';
      if (c.db === 0) {
        label =
          c.da === 1
            ? gender('Ayah', 'Ibu', 'Orang tua')
            : c.da === 2
              ? gender('Kakek', 'Nenek', 'Orang tua dari orang tua')
              : c.da === 3
                ? 'Buyut'
                : `Leluhur ${c.da} generasi`;
      } else if (c.da === 0) {
        label =
          c.db === 1
            ? 'Anak'
            : c.db === 2
              ? 'Cucu'
              : c.db === 3
                ? 'Cicit'
                : `Keturunan ${c.db} generasi`;
      } else if (c.da === 1 && c.db === 1) {
        const pa = (this.parents.get(a) || [])
            .filter((x) => x.type === 'biological')
            .map((x) => x.parent),
          pb = (this.parents.get(b) || [])
            .filter((x) => x.type === 'biological')
            .map((x) => x.parent);
        label =
          pa.length >= 2 && pa.length === pb.length && pa.every((x) => pb.includes(x))
            ? 'Saudara kandung'
            : pa.length >= 2 && pb.length >= 2
              ? 'Saudara seayah / seibu'
              : 'Saudara (data orang tua belum lengkap)';
      } else if (c.da === 2 && c.db === 1) label = gender('Paman', 'Bibi', 'Saudara orang tua');
      else if (c.da === 1 && c.db === 2) label = 'Keponakan';
      else if (Math.min(c.da, c.db) === 1)
        label =
          c.da > c.db
            ? `Saudara leluhur (${c.da - c.db} generasi di atas)`
            : `Keturunan saudara (${c.db - c.da} generasi di bawah)`;
      else {
        const degree = Math.min(c.da, c.db) - 1;
        label = `Sepupu ${degree === 1 ? 'pertama' : degree === 2 ? 'kedua' : `tingkat ${degree}`}`;
        if (c.da !== c.db) label += `, berbeda ${Math.abs(c.da - c.db)} generasi`;
      }
      if (c.adoptive) label += ' (melalui adopsi)';
      return {
        label,
        level: c.da - c.db,
        levels,
        path: c.path,
        steps: c.path.slice(1).map((_, i) => (i < c.da ? 'orang tua' : 'anak')),
        basis: c.unspecified
          ? 'Jenis hubungan orang tua belum dicatat'
          : c.adoptive
            ? 'Hubungan adopsi'
            : 'Garis keturunan',
        incomplete: c.unspecified || [...aa.values(), ...bb.values()].some((ws) => ws.length >= 8),
      };
    }
    const adjacency = new Map<string, { id: string; step: string }[]>();
    const push = (x: string, y: string, step: string) => {
      if (this.people.has(x) && this.people.has(y))
        adjacency.set(x, [...(adjacency.get(x) || []), { id: y, step }]);
    };
    for (const e of this.family.parents) {
      push(e.child, e.parent, e.type === 'guardian' ? 'wali' : 'orang tua');
      push(e.parent, e.child, e.type === 'guardian' ? 'anak asuh' : 'anak');
    }
    for (const p of this.family.partners) {
      push(p.a, p.b, p.former ? 'mantan pasangan' : 'pasangan');
      push(p.b, p.a, p.former ? 'mantan pasangan' : 'pasangan');
    }
    const queue = [{ id: a, path: [a], steps: [] as string[] }],
      seen = new Set([a]);
    for (let i = 0; i < queue.length; i++) {
      const q = queue[i];
      for (const e of adjacency.get(q.id) || []) {
        if (seen.has(e.id)) continue;
        seen.add(e.id);
        const n = { id: e.id, path: [...q.path, e.id], steps: [...q.steps, e.step] };
        if (e.id === b) {
          const st = n.steps;
          const label =
            st.length === 1
              ? st[0] === 'pasangan'
                ? 'Pasangan'
                : st[0] === 'mantan pasangan'
                  ? 'Mantan pasangan'
                  : st[0] === 'wali'
                    ? 'Wali'
                    : 'Anak asuh'
              : st.join(' → ');
          return {
            ...none,
            label,
            path: n.path,
            steps: n.steps,
            basis: 'Hubungan melalui pasangan atau perwalian',
          };
        }
        queue.push(n);
      }
    }
    return none;
  }
}
export function generationLabel(r: Pick<Relation, 'levels' | 'level'>) {
  if (r.levels.length > 1)
    return `Beberapa tingkat: ${r.levels.map((x) => (x > 0 ? `+${x}` : x)).join(', ')}`;
  if (r.level === null) return 'Generasi belum diketahui';
  return r.level === 0
    ? 'Segenerasi'
    : `${Math.abs(r.level)} generasi ${r.level > 0 ? 'di atas' : 'di bawah'}`;
}
export function searchPeople(people: Summary[], query: string) {
  const normalize = (s: string) =>
    s
      .normalize('NFKD')
      .replace(/[\u0300-\u036f]/g, '')
      .toLocaleLowerCase('id-ID')
      .trim()
      .replace(/\s+/g, ' ');
  const q = normalize(query),
    tokens = q.split(' ');
  return people
    .map((p) => {
      const name = normalize(p.name),
        nick = normalize([p.nickname, ...(p.nicknames || [])].join(' ')),
        words = `${name} ${nick}`.split(' ');
      const score = !q
        ? 4
        : name === q || nick === q
          ? 0
          : tokens.every((t) => words.some((w) => w.startsWith(t)))
            ? 1
            : tokens.every((t) => `${name} ${nick}`.includes(t))
              ? 2
              : 9;
      return { p, score };
    })
    .filter((x) => x.score < 9)
    .sort(
      (a, b) =>
        a.score - b.score ||
        a.p.name.localeCompare(b.p.name, 'id-ID') ||
        a.p.id.localeCompare(b.p.id),
    )
    .map((x) => x.p);
}
export function visiblePeople(
  f: Family,
  focus: string,
  mode: string,
  depth: number,
  extra: string[] = [],
  limit = 120,
) {
  const active = new Set(f.people.filter((p) => !p.archived).map((p) => p.id)),
    ids = new Set<string>(),
    queue = [{ id: focus, depth: 0 }];
  if (mode === 'all') return { ids: active, truncated: false };
  if (!active.has(focus)) return { ids, truncated: false };
  ids.add(focus);
  let truncated = false;
  const insert = (id: string, d: number) => {
    if (!active.has(id) || ids.has(id)) return;
    if (ids.size >= limit) {
      truncated = true;
      return;
    }
    ids.add(id);
    queue.push({ id, depth: d });
  };
  // Preserve relationship witness nodes before filling neighborhood.
  for (const id of extra) insert(id, depth);
  const adj = new Map<string, string[]>();
  const connect = (a: string, b: string) => adj.set(a, [...(adj.get(a) || []), b]);
  for (const e of f.parents) {
    if (mode !== 'descendants') connect(e.child, e.parent);
    if (mode !== 'ancestors') connect(e.parent, e.child);
  }
  for (const e of f.partners) {
    connect(e.a, e.b);
    connect(e.b, e.a);
  }
  for (let i = 0; i < queue.length; i++) {
    const q = queue[i];
    if (q.depth >= depth) continue;
    for (const id of adj.get(q.id) || []) insert(id, q.depth + 1);
  }
  return { ids, truncated };
}
