/**
 * Places the people on a route as a small family tree: older generations above, a new
 * column at every turn or marriage, and the ancestor two lines share centred over both.
 */
export type DrawnNode = {
  id: string;
  /** Index on the path, or null for the shared ancestor's partner beside it. */
  index: number | null;
  column: number;
  row: number;
};
export type DrawnFold = { column: number; row: number; count: number };
export type DrawnLine = {
  kind: 'parent' | 'partner' | 'stretch';
  /** Drawn dashed: a former marriage, a guardian, or a stretch with people left out. */
  weak: boolean;
  from: { column: number; row: number };
  to: { column: number; row: number };
};
export type RelationDrawing = {
  nodes: DrawnNode[];
  folds: DrawnFold[];
  lines: DrawnLine[];
  /** Set when both lines descend from a couple: their line starts between the two cards. */
  couple: { column: number; row: number } | null;
  columns: number;
  rows: number;
};

const verticalStep: Record<string, number> = {
  'orang tua': -1,
  wali: -1,
  anak: 1,
  'anak asuh': 1,
};

const directions = (steps: string[]) => steps.map((step) => verticalStep[step] || 0);

/**
 * The same route with only the people the answer names. A stretch straight up or down
 * stays in its column; any other starts a new one. Only generations in use get a row.
 */
export function relationOverview(
  path: string[],
  steps: string[],
  named: string[],
): RelationDrawing {
  const nodes: DrawnNode[] = [{ id: path[0], index: 0, column: 0, row: 0 }];
  let straight = 0;
  for (const id of named) {
    const last = nodes.at(-1)!;
    const index = path.indexOf(id);
    const moves = directions(steps.slice(last.index!, index));
    const line = moves.every((move) => move === moves[0]) ? moves[0] : 0;
    // Turning back in the same column would land on people already drawn there.
    const same = line !== 0 && straight !== -line;
    straight = line;
    nodes.push({
      id,
      index,
      column: last.column + (same ? 0 : 1),
      row: last.row + moves.reduce((sum, move) => sum + move, 0),
    });
  }
  const used = [...new Set(nodes.map((node) => node.row))].sort((a, b) => a - b);
  for (const node of nodes) node.row = used.indexOf(node.row);
  const place = ({ column, row }: DrawnNode) => ({ column, row });
  return {
    nodes,
    folds: [],
    lines: nodes.slice(1).map((node, i) => ({
      kind: 'stretch',
      weak: node.index! - nodes[i].index! > 1,
      from: place(nodes[i]),
      to: place(node),
    })),
    couple: null,
    columns: nodes.at(-1)!.column + 1,
    rows: used.length,
  };
}

export function relationDrawing(
  path: string[],
  steps: string[],
  {
    keep = [],
    expanded = false,
    couple,
  }: {
    /** People the answer mentions, who must not disappear into a fold. */
    keep?: string[];
    expanded?: boolean;
    /** A shared ancestor on the path and their partner, in the order to draw them. */
    couple?: [string, string];
  } = {},
): RelationDrawing {
  const direction = directions(steps);
  const column = [0];
  const level = [0];
  let edge = 0;
  direction.forEach((step, i) => {
    const turn = i > 0 && step !== 0 && direction[i - 1] === -step;
    if (turn) column[i] = edge + 0.5;
    if (turn || step === 0) edge++;
    column.push(edge);
    level.push(level[i] + step);
  });

  // A generation where every line passes straight through says nothing by itself.
  const passing = path.map(
    (id, i) =>
      i > 0 &&
      i < path.length - 1 &&
      direction[i] !== 0 &&
      direction[i] === direction[i - 1] &&
      !keep.includes(id),
  );
  const top = Math.min(...level);
  const bottom = Math.max(...level);
  const quiet = (value: number) => level.every((other, i) => other !== value || passing[i]);
  const rowOf = new Map<number, number>();
  const folded = new Set<number>();
  let rows = 0;
  for (let value = top; value <= bottom;) {
    let end = value;
    while (!expanded && end <= bottom && quiet(end)) end++;
    if (end - value >= 2) {
      for (let i = value; i < end; i++) {
        rowOf.set(i, rows);
        folded.add(i);
      }
      value = end;
    } else rowOf.set(value++, rows);
    rows++;
  }

  const at = (i: number) => ({ column: column[i], row: rowOf.get(level[i])! });
  const nodes: DrawnNode[] = [];
  const folds = new Map<string, DrawnFold>();
  path.forEach((id, index) => {
    const place = at(index);
    if (!folded.has(level[index])) return void nodes.push({ id, index, ...place });
    const key = `${place.column}/${place.row}`;
    const fold = folds.get(key);
    if (fold) fold.count++;
    else folds.set(key, { ...place, count: 1 });
  });
  const lines = steps.flatMap((step, i): DrawnLine[] => {
    const [from, to] = [at(i), at(i + 1)];
    if (from.row === to.row && from.column === to.column) return [];
    return [
      {
        kind: direction[i] ? 'parent' : 'partner',
        weak: step === 'mantan pasangan' || step === 'wali' || step === 'anak asuh',
        from,
        to,
      },
    ];
  });
  const shared = couple && nodes.find((node) => couple.includes(node.id));
  const joint = shared ? { column: shared.column, row: shared.row } : null;
  if (couple && shared) {
    const [left, right] = couple;
    const apex = nodes.indexOf(shared);
    const other = { id: shared.id === left ? right : left, index: null, row: shared.row };
    const side = shared.id === left ? -0.5 : 0.5;
    nodes.splice(
      apex,
      1,
      { ...shared, column: shared.column + side },
      { ...other, column: shared.column - side },
    );
  }
  return {
    nodes,
    folds: [...folds.values()],
    lines,
    couple: joint,
    columns: Math.max(...column) + 1,
    rows,
  };
}
