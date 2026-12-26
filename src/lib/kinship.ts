import type { Family, Relation, Seniority, Summary, Gender } from './types';
/** Links that say who looks after someone, not who they descend from or married. */
const guardianSteps = new Set(['wali', 'anak asuh']);
type Witness = { distance: number; path: string[]; adoptive: boolean; unspecified: boolean };
function marriageLabel(steps: string[], gender: Gender) {
  const gendered = (male: string, female: string, neutral: string) =>
    gender === 'male' ? male : gender === 'female' ? female : neutral;
  switch (steps.join('/')) {
    case 'orang tua/pasangan/anak':
      return gendered('Saudara tiri laki-laki', 'Saudara tiri perempuan', 'Saudara tiri');
    case 'anak/pasangan/orang tua':
      return 'Besan';
    case 'orang tua/orang tua/orang tua/anak/pasangan':
    case 'pasangan/orang tua/orang tua/orang tua/anak':
      return gendered('Paman buyut ipar', 'Bibi buyut ipar', 'Saudara kakek/nenek ipar');
    case 'orang tua/anak/anak/anak/pasangan':
    case 'pasangan/orang tua/anak/anak/anak':
      return gendered(
        'Anak keponakan ipar laki-laki',
        'Anak keponakan ipar perempuan',
        'Anak keponakan ipar',
      );
    case 'pasangan/orang tua/orang tua':
      return gendered('Kakek mertua', 'Nenek mertua', 'Kakek / nenek mertua');
    case 'anak/anak/pasangan':
      return gendered('Suami cucu', 'Istri cucu', 'Pasangan cucu');
    case 'orang tua/orang tua/pasangan':
    case 'orang tua/pasangan/orang tua':
      return gendered('Kakek tiri', 'Nenek tiri', 'Kakek / nenek tiri');
    case 'pasangan/anak/anak':
    case 'anak/pasangan/anak':
      return gendered('Cucu tiri laki-laki', 'Cucu tiri perempuan', 'Cucu tiri');
    case 'orang tua/orang tua/anak/anak/pasangan':
    case 'pasangan/orang tua/orang tua/anak/anak':
      return 'Sepupu ipar';
    case 'pasangan/orang tua/anak/pasangan':
      return 'Sesama ipar';
    case 'pasangan/orang tua':
      return gendered('Ayah mertua', 'Ibu mertua', 'Mertua');
    case 'anak/pasangan':
      return gendered('Menantu laki-laki', 'Menantu perempuan', 'Menantu');
    case 'orang tua/anak/pasangan':
    case 'pasangan/orang tua/anak':
      return gendered('Ipar laki-laki', 'Ipar perempuan', 'Ipar');
    case 'orang tua/pasangan':
      return gendered('Ayah tiri', 'Ibu tiri', 'Orang tua tiri');
    case 'pasangan/anak':
      return gendered('Anak tiri laki-laki', 'Anak tiri perempuan', 'Anak tiri');
    case 'orang tua/orang tua/anak/pasangan':
    case 'pasangan/orang tua/orang tua/anak':
      return gendered('Paman ipar', 'Bibi ipar', 'Paman/bibi ipar');
    case 'orang tua/anak/anak/pasangan':
    case 'pasangan/orang tua/anak/anak':
      return gendered('Keponakan ipar laki-laki', 'Keponakan ipar perempuan', 'Keponakan ipar');
    default:
      return undefined;
  }
}
/** Older or younger only when the recorded parts of both dates differ: 1960 against 1960-05 is open. */
export function compareBirthDates(a: string, b: string): Seniority | undefined {
  const length = Math.min(a.length, b.length);
  const [x, y] = [a.slice(0, length), b.slice(0, length)];
  return !length || x === y ? undefined : x < y ? 'older' : 'younger';
}
export class Kinship {
  people: Map<string, Family['people'][number]>;
  parents = new Map<string, Family['parents']>();
  cache = new Map<string, Map<string, Witness[]>>();
  private partners?: Set<string>;
  private guardians?: Map<string, string>;
  private adjacency?: Map<string, { id: string; step: string }[]>;
  private routes = new Map<string, Map<string, { previous: string; step: string }>>();
  constructor(public family: Family) {
    this.people = new Map(family.people.filter((p) => !p.archived).map((p) => [p.id, p]));
    for (const e of family.parents)
      if (this.people.has(e.parent) && this.people.has(e.child) && e.type !== 'guardian')
        this.parents.set(e.child, [...(this.parents.get(e.child) || []), e]);
  }
  private partnerOf(a: string, b: string) {
    if (!this.partners) {
      this.partners = new Set();
      for (const link of this.family.partners)
        if (!link.former) this.partners.add(`${link.a}|${link.b}`).add(`${link.b}|${link.a}`);
    }
    return this.partners.has(`${a}|${b}`);
  }
  private guardianStep(a: string, b: string) {
    if (!this.guardians) {
      this.guardians = new Map();
      for (const link of this.family.parents)
        if (link.type === 'guardian')
          this.guardians
            .set(`${link.child}|${link.parent}`, 'wali')
            .set(`${link.parent}|${link.child}`, 'anak asuh');
    }
    return this.guardians.get(`${a}|${b}`);
  }
  /** Siblings who share a parent through links that are not all adoptive. */
  private siblingLabel(a: string, b: string) {
    const links = [this.parents.get(a) || [], this.parents.get(b) || []];
    const ids = (type?: string) =>
      links.map((side) => [
        ...new Set(side.filter((x) => !type || x.type === type).map((x) => x.parent)),
      ]);
    const same = ([x, y]: string[][]) => x.length === y.length && x.every((id) => y.includes(id));
    const complete = ([x, y]: string[][]) => x.length >= 2 && y.length >= 2;
    const biological = ids('biological'),
      all = ids();
    if (complete(biological))
      return same(biological) ? 'Saudara kandung' : 'Saudara seayah / seibu';
    if (!complete(all)) return 'Saudara (data orang tua belum lengkap)';
    return same(all) && links.flat().some((x) => x.type === 'unspecified')
      ? 'Saudara (jenis hubungan belum dicatat)'
      : 'Saudara seayah / seibu';
  }
  /** Whether `a` was born before `b`, or undefined when the records do not settle it. */
  private bornBefore(a: string, b: string): Seniority | undefined {
    const [x, y] = [this.people.get(a)!, this.people.get(b)!];
    // Two guesses a few years apart do not settle who is older.
    const unsure =
      (x.dobApprox || y.dobApprox) &&
      Math.abs(Number(x.dob.slice(0, 4)) - Number(y.dob.slice(0, 4))) <= 5;
    const byDate = unsure ? undefined : compareBirthDates(x.dob, y.dob);
    if (byDate || !x.birthOrder || !y.birthOrder || x.birthOrder === y.birthOrder) return byDate;
    // Half-siblings may be counted separately, so birth order needs the same parents.
    const parents = (id: string) => new Set((this.parents.get(id) || []).map((e) => e.parent));
    const [p, q] = [parents(a), parents(b)];
    if (!p.size || p.size !== q.size || [...p].some((id) => !q.has(id))) return undefined;
    return x.birthOrder < y.birthOrder ? 'older' : 'younger';
  }
  /** Seniority for relations by marriage, following the sibling pair they come through. */
  private marriageSeniority(steps: string[], path: string[]) {
    switch (steps.join('/')) {
      case 'orang tua/anak/pasangan':
        return { seniority: this.bornBefore(path[2], path[0]) };
      case 'pasangan/orang tua/anak':
        return { seniority: this.bornBefore(path[3], path[1]) };
      case 'orang tua/pasangan/anak':
        return { seniority: this.bornBefore(path[3], path[0]) };
      case 'orang tua/orang tua/anak/pasangan':
        return {
          seniority: this.bornBefore(path[3], path[1]),
          via: this.people.get(path[1])!.gender,
        };
      default:
        return {};
    }
  }
  private routesFrom(from: string) {
    const cached = this.routes.get(from);
    if (cached) return cached;
    if (!this.adjacency) {
      const adjacency = new Map<string, { id: string; step: string }[]>();
      const push = (a: string, b: string, step: string) => {
        if (!this.people.has(a) || !this.people.has(b)) return;
        const neighbors = adjacency.get(a) || [];
        neighbors.push({ id: b, step });
        adjacency.set(a, neighbors);
      };
      for (const link of this.family.parents) {
        push(link.child, link.parent, link.type === 'guardian' ? 'wali' : 'orang tua');
        push(link.parent, link.child, link.type === 'guardian' ? 'anak asuh' : 'anak');
      }
      // Of two equally short routes, prefer the one through a current marriage.
      for (const former of [false, true])
        for (const link of this.family.partners.filter((x) => !!x.former === former)) {
          push(link.a, link.b, former ? 'mantan pasangan' : 'pasangan');
          push(link.b, link.a, former ? 'mantan pasangan' : 'pasangan');
        }
      this.adjacency = adjacency;
    }
    // All graph labels share one reference. Traverse once, reconstruct only the
    // requested witness paths, instead of rebuilding/traversing for every person.
    const routes = new Map<string, { previous: string; step: string }>();
    const queue = [from],
      seen = new Set(queue);
    const visit = (id: string, guardians: boolean) => {
      for (const neighbor of this.adjacency!.get(id) || []) {
        if (seen.has(neighbor.id) || guardianSteps.has(neighbor.step) !== guardians) continue;
        seen.add(neighbor.id);
        routes.set(neighbor.id, { previous: id, step: neighbor.step });
        queue.push(neighbor.id);
      }
    };
    // Follow family and marriage as far as they go; guardianship only reaches whoever is left.
    let family = 0,
      guardian = 0;
    while (guardian < queue.length) {
      for (; family < queue.length; family++) visit(queue[family], false);
      for (const end = queue.length; guardian < end; guardian++) visit(queue[guardian], true);
    }
    this.routes.set(from, routes);
    if (this.routes.size > 8) this.routes.delete(this.routes.keys().next().value!);
    return routes;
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
    if (a === b) return { ...none, label: 'Titik awal', level: 0, levels: [0], path: [a] };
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
    // A recorded parent or child is that first, even when also related by blood another way.
    const direct = (x: { da: number; db: number }) => Number(x.da + x.db === 1);
    if (!candidates.some(direct) && this.partnerOf(a, b))
      return {
        ...none,
        label: 'Pasangan',
        path: [a, b],
        steps: ['pasangan'],
        basis: 'Hubungan melalui pasangan atau perwalian',
      };
    candidates.sort(
      (x, y) =>
        direct(y) - direct(x) ||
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
            ? gender('Putra', 'Putri', 'Anak')
            : c.db === 2
              ? gender('Cucu laki-laki', 'Cucu perempuan', 'Cucu')
              : c.db === 3
                ? 'Cicit'
                : `Keturunan ${c.db} generasi`;
      } else if (c.da === 1 && c.db === 1) {
        label = c.adoptive ? 'Saudara angkat' : this.siblingLabel(a, b);
      } else if (c.da === 2 && c.db === 1) label = gender('Paman', 'Bibi', 'Saudara orang tua');
      else if (c.da === 1 && c.db === 2)
        label = gender('Keponakan laki-laki', 'Keponakan perempuan', 'Keponakan');
      else if (c.da === 3 && c.db === 1)
        label = gender('Paman buyut', 'Bibi buyut', 'Saudara kakek / nenek');
      else if (c.da === 1 && c.db === 3)
        label = gender('Anak keponakan laki-laki', 'Anak keponakan perempuan', 'Anak keponakan');
      else if (Math.min(c.da, c.db) === 1)
        label =
          c.da > c.db
            ? `Saudara leluhur (${c.da - c.db} generasi di atas)`
            : `Keturunan saudara (${c.db - c.da} generasi di bawah)`;
      else {
        const degree = Math.min(c.da, c.db) - 1;
        label = `Sepupu ${degree === 1 ? 'pertama' : degree === 2 ? 'kedua' : `tingkat ${degree}`}`;
        if (degree === 1 && Math.abs(c.da - c.db) === 1)
          label = c.da > c.db ? 'Sepupu orang tua' : 'Anak sepupu';
        else if (degree === 1 && Math.abs(c.da - c.db) === 2)
          label = c.da > c.db ? 'Sepupu kakek / nenek' : 'Cucu sepupu';
        else if (c.da !== c.db) label += `, berbeda ${Math.abs(c.da - c.db)} generasi`;
      }
      if (c.adoptive && label !== 'Saudara angkat') label += ' (melalui adopsi)';
      // Siblings, aunts, uncles and same-generation cousins: compare the two siblings where
      // the lines part. Equally close lines that disagree leave the question open.
      let seniority: Seniority | undefined;
      if (c.db >= 1 && (c.da === c.db || (c.da === 2 && c.db === 1))) {
        const found = new Set(
          candidates
            .filter((x) => x.da === c.da && x.db === c.db && x.adoptive === c.adoptive)
            .map((x) => this.bornBefore(x.path[x.da + 1], x.path[x.da - 1])),
        );
        if (found.size === 1) [seniority] = found;
      }
      return {
        label,
        ...(seniority ? { seniority } : {}),
        ...(c.da === 2 && c.db === 1 ? { via: this.people.get(c.path[1])!.gender } : {}),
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
    const guardian = this.guardianStep(a, b);
    if (guardian)
      return {
        ...none,
        label: guardian === 'wali' ? 'Wali' : 'Anak asuh',
        path: [a, b],
        steps: [guardian],
        basis: 'Hubungan melalui pasangan atau perwalian',
      };
    const routes = this.routesFrom(a);
    if (routes.has(b)) {
      const path = [b],
        steps: string[] = [];
      let current = b;
      while (current !== a) {
        const route = routes.get(current)!;
        steps.push(route.step);
        path.push(route.previous);
        current = route.previous;
      }
      path.reverse();
      steps.reverse();
      const st = steps;
      const label =
        st.length === 1 // Current partners and guardians were answered above.
          ? 'Mantan pasangan'
          : marriageLabel(st, this.people.get(b)!.gender) || st.join(' → ');
      return {
        ...none,
        label,
        ...this.marriageSeniority(steps, path),
        path,
        steps,
        basis: 'Hubungan melalui pasangan atau perwalian',
      };
    }
    return none;
  }
}
/** Generations to show around the focus: 0 means no limit, and nothing given means 2. */
export function graphDepth(value: string | null) {
  const depth = value?.trim() ? Number(value) : NaN;
  return Number.isFinite(depth) ? Math.max(0, Math.min(6, Math.trunc(depth))) : 2;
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
    maxDepth = depth || Infinity,
    ids = new Set<string>(),
    reached = new Set([focus]),
    queue = [{ id: focus, depth: 0 }];
  if (mode === 'all') return { ids: active, truncated: false };
  if (!active.has(focus)) return { ids, truncated: false };
  ids.add(focus);
  let truncated = false;
  const show = (id: string) => {
    if (!active.has(id)) return false;
    if (!ids.has(id) && ids.size >= limit) {
      truncated = true;
      return false;
    }
    ids.add(id);
    return true;
  };
  const insert = (id: string, d: number) => {
    if (reached.has(id) || !show(id)) return;
    reached.add(id);
    queue.push({ id, depth: d });
  };
  // Relationship witnesses get their place first, but the view is not explored from them:
  // only from those it reaches by itself.
  extra.forEach(show);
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
    if (q.depth >= maxDepth) continue;
    for (const id of adj.get(q.id) || []) insert(id, q.depth + 1);
  }
  return { ids, truncated };
}
