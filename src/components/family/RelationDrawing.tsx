'use client';
import { useState } from 'react';
import { ChevronsUpDown } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { relationDrawing, relationOverview } from '@/lib/relation-drawing';
import { stepTerm } from '@/lib/relation-explain';
import { relationPhrase } from '@/lib/relation-words';
import { usePreferences } from '../Preferences';
import type { RelationResult } from './types';

/* In rem, so the drawing grows with the reader's text size. */
const FOLD = { width: 6.4, height: 3 };
const GAP = { column: 0.75, row: 1.5 };
/** Columns that fit beside the tree and on a phone; three need narrower cards. */
const FITTING = 3;

/** The route between two people as a small tree, oldest generation on top. */
export default function RelationDrawing({
  result,
  self,
  onProfile,
}: {
  result: RelationResult;
  self?: string;
  onProfile: (id: string) => void;
}) {
  const { t, locale } = usePreferences();
  const [expanded, setExpanded] = useState(false);
  const [everyone, setEveryone] = useState(false);
  const { path, steps, meet, roles, people, hops } = result;
  const keep = hops.map((hop) => hop.to);
  const couple =
    meet.length === 2
      ? ([...meet]
          .sort((a, b) => Number(b.gender === 'male') - Number(a.gender === 'male'))
          .map((hop) => hop.to) as [string, string])
      : undefined;
  const full = relationDrawing(path, steps, { keep, expanded, couple });
  // A long way round through several marriages is too wide to take in at once.
  const wide = full.columns > FITTING && hops.length > 1;
  const overview = wide && !everyone;
  const drawing = overview ? relationOverview(path, steps, keep) : full;
  const CARD = drawing.columns > 2 ? { width: 6.4, height: 5.75 } : { width: 9.25, height: 4.75 };

  const foldRows = new Set(drawing.folds.map((fold) => fold.row));
  const heights = Array.from({ length: drawing.rows }, (_, row) =>
    foldRows.has(row) ? FOLD.height : CARD.height,
  );
  const top = (row: number) =>
    heights.slice(0, row).reduce((sum, height) => sum + height + GAP.row, 0);
  const centre = (column: number) => column * (CARD.width + GAP.column) + CARD.width / 2;
  const width = drawing.columns * (CARD.width + GAP.column) - GAP.column;
  const height = top(drawing.rows) - GAP.row;
  const rem = (value: number) => `${value}rem`;

  const lineFor = ({ kind, from, to }: (typeof drawing.lines)[number]) => {
    if (kind === 'partner') {
      const y = top(from.row) + heights[from.row] / 2;
      return `M${centre(from.column)} ${y}H${centre(to.column)}`;
    }
    if (kind === 'stretch' && from.column !== to.column) {
      // Turns in the gap between the columns, clear of every card.
      const middle = (row: number) => top(row) + heights[row] / 2;
      const gutter = centre(from.column) + (CARD.width + GAP.column) / 2;
      return `M${centre(from.column)} ${middle(from.row)}H${gutter}V${middle(to.row)}H${centre(to.column)}`;
    }
    const [above, below] = from.row < to.row ? [from, to] : [to, from];
    const joint =
      drawing.couple?.row === above.row && drawing.couple.column === above.column ? 0.5 : 1;
    const start = top(above.row) + heights[above.row] * joint;
    const end = top(below.row);
    return `M${centre(above.column)} ${start}V${end - GAP.row / 2}H${centre(below.column)}V${end}`;
  };
  const shortName = (person: (typeof people)[number]) =>
    person.nickname || person.name.split(' ')[0];
  const caption = (index: number) => {
    if (index === 0) return t(path[0] === self ? 'Anda' : 'Orang acuan');
    if (path[index] === self) return t('Anda');
    const role = roles[index];
    if (role) return relationPhrase(role, locale);
    const hop = hops.find((item) => item.to === path[index]);
    const before = overview && hop ? path.indexOf(hop.from) : index - 1;
    const term =
      overview && hop
        ? relationPhrase(hop, locale)
        : stepTerm(steps[index - 1], people[index].gender, locale);
    const name = shortName(people[before]);
    return locale === 'en' ? `${name}’s ${term}` : `${term} ${name}`;
  };

  return (
    <div className="relation-drawing">
      <div
        className="relation-drawing-scroll"
        tabIndex={0}
        role="group"
        aria-label={t('Gambar hubungan')}
      >
        <div className="relation-drawing-canvas" style={{ width: rem(width), height: rem(height) }}>
          <svg aria-hidden="true" viewBox={`0 0 ${width} ${height}`}>
            {drawing.couple && (
              <path
                d={`M${centre(drawing.couple.column - 0.5)} ${top(drawing.couple.row) + CARD.height / 2}H${centre(drawing.couple.column + 0.5)}`}
              />
            )}
            {drawing.lines.map((line, i) => (
              <path key={i} className={line.weak ? 'weak' : undefined} d={lineFor(line)} />
            ))}
          </svg>
          {drawing.nodes.map((node) => {
            const shared = meet.find((hop) => hop.to === node.id);
            const end = node.index === 0 ? 'start' : node.index === path.length - 1 ? 'end' : '';
            return (
              <Button
                variant="bare"
                key={node.id}
                className={`relation-node ${end} ${shared ? 'shared' : ''}`}
                style={{
                  left: rem(centre(node.column) - CARD.width / 2),
                  top: rem(top(node.row)),
                  width: rem(CARD.width),
                  height: rem(CARD.height),
                }}
                onClick={() => onProfile(node.id)}
              >
                <strong>{node.index === null ? shared!.name : people[node.index].name}</strong>
                <small>
                  {node.index === null ? relationPhrase(shared!, locale) : caption(node.index)}
                </small>
              </Button>
            );
          })}
          {drawing.folds.map((fold) => (
            <Button
              variant="bare"
              key={`${fold.column}-${fold.row}`}
              className="relation-fold"
              aria-label={t(`Tampilkan ${fold.count} generasi di antaranya`)}
              style={{
                left: rem(centre(fold.column) - FOLD.width / 2),
                top: rem(top(fold.row)),
                width: rem(FOLD.width),
                height: rem(FOLD.height),
              }}
              onClick={() => setExpanded(true)}
            >
              <ChevronsUpDown size={15} aria-hidden="true" />
              {t(`${fold.count} generasi`)}
            </Button>
          ))}
        </div>
      </div>
      {wide && (
        <Button size="text" variant="link" onClick={() => setEveryone(!everyone)}>
          {t(everyone ? 'Ringkas lagi' : `Tampilkan semua ${path.length} orang`)}
        </Button>
      )}
      {expanded && !wide && (
        <Button size="text" variant="link" onClick={() => setExpanded(false)}>
          {t('Ringkas lagi')}
        </Button>
      )}
    </div>
  );
}
