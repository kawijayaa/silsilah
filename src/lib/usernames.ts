// Matches the account API's username rule.
export const usernamePattern = /^[a-z0-9][a-z0-9._-]{2,49}$/;
/** Suggests an unused username from a member's nickname or name, e.g. "Siti Nurhaliza" → "siti.nurhaliza". */
export function suggestUsername(
  person: { name: string; nickname?: string },
  taken: Iterable<string>,
): string {
  const used = new Set([...taken].map((username) => username.toLowerCase()));
  const slug = (text: string) =>
    text
      .normalize('NFKD')
      .replace(/[̀-ͯ]/g, '')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '.')
      .replace(/^\.+|\.+$/g, '')
      .slice(0, 44)
      .replace(/\.+$/, '');
  let base = slug(person.name) || slug(person.nickname || '');
  if (base.length < 3) base = `anggota${base ? '.' + base : ''}`;
  if (!used.has(base)) return base;
  for (let suffix = 2; ; suffix++) if (!used.has(`${base}${suffix}`)) return `${base}${suffix}`;
}
