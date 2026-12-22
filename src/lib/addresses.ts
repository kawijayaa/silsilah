/**
 * Every address relatives see or share is in Indonesian, while the code keeps its English
 * names. This file is the only place that translates between the two.
 */
const modeWords = {
  family: 'keluarga',
  branch: 'cabang',
  list: 'daftar',
  all: 'semua',
  nearby: 'dekat',
  ancestors: 'leluhur',
  descendants: 'keturunan',
} as const;
type Mode = keyof typeof modeWords;
export const modeWord = (mode: Mode): string => modeWords[mode];
export const modeFromWord = (word?: string | null): Mode | undefined =>
  (Object.keys(modeWords) as Mode[]).find((mode) => modeWords[mode] === word);

export const genderWord = (gender: string) =>
  gender === 'male' ? 'laki-laki' : gender === 'female' ? 'perempuan' : '';

/** Opened cards: `up:<id>` in the code is `atas:<id>` in an address. */
export const openedWord = (key: string) => key.replace(/^up:/, 'atas:').replace(/^down:/, 'bawah:');
export const openedFromWord = (word: string) =>
  word.replace(/^atas:/, 'up:').replace(/^bawah:/, 'down:');

export const RELATIONS_PAGE = 'hubungan';
export type ViewAddress = {
  relations?: boolean;
  compared?: string;
  focus?: string;
  reference?: string;
  mode?: Mode;
  depth?: number;
  branch?: string;
  opened?: string[];
};
export function viewAddress(view: ViewAddress) {
  const params = new URLSearchParams();
  if (view.relations) params.set('halaman', RELATIONS_PAGE);
  if (view.reference) params.set('dari', view.reference);
  if (view.relations && view.compared) params.set('dengan', view.compared);
  if (view.focus) params.set('fokus', view.focus);
  if (view.mode) params.set('tampilan', modeWord(view.mode));
  if (view.depth !== undefined) params.set('generasi', String(view.depth));
  if (view.branch) params.set('cabang', view.branch);
  for (const key of view.opened || []) params.append('buka', openedWord(key));
  return params;
}

const oldNames: Record<string, string> = {
  tool: 'halaman',
  with: 'dengan',
  target: 'fokus',
  person: 'fokus',
  ref: 'dari',
  acuan: 'dari',
  mode: 'tampilan',
  depth: 'generasi',
  branch: 'cabang',
  open: 'buka',
};
/**
 * Links shared before addresses were in Indonesian (`/?tool=relations&ref=…`) keep working:
 * this returns today's form, or null when nothing needs to change.
 */
export function upgradeAddress(params: URLSearchParams): URLSearchParams | null {
  if (![...params.keys()].some((key) => Object.hasOwn(oldNames, key))) return null;
  const next = new URLSearchParams();
  for (const [key, value] of params) {
    const old = Object.hasOwn(oldNames, key);
    next.append(
      old ? oldNames[key] : key,
      !old
        ? value
        : key === 'tool'
          ? ({ relations: RELATIONS_PAGE, requests: 'permintaan' }[value] ?? value)
          : key === 'mode'
            ? Object.hasOwn(modeWords, value)
              ? modeWord(value as Mode)
              : value
            : key === 'open'
              ? openedWord(value)
              : value,
    );
  }
  return next;
}
