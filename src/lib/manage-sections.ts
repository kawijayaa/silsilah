/** Subpages of /kelola. The empty id is the overview at /kelola itself. */
export const manageSections = ['', 'akun', 'cabang', 'arsip', 'data', 'riwayat'] as const;
export type ManageSection = (typeof manageSections)[number];
export const isManageSection = (value: string): value is ManageSection =>
  (manageSections as readonly string[]).includes(value);
export const manageHref = (section: ManageSection) => (section ? `/kelola/${section}` : '/kelola');
/** The section a /kelola path points at, or null for an unknown subpage. */
export function sectionFromPath(pathname: string): ManageSection | null {
  const rest = pathname.replace(/^\/kelola\/?/, '').replace(/\/$/, '');
  return isManageSection(rest) ? rest : null;
}
