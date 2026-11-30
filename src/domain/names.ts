// Names (ERD v2): every account has a first name and a last name. The full name shown on screen is
// the two joined. A person who typed only one name is stored with that name in both fields.

export interface PersonName {
  firstName: string;
  lastName: string;
}

/** "First Last" for display, e-mail and search results. */
export function displayName(p: PersonName): string {
  return `${p.firstName} ${p.lastName}`.trim();
}

/** Splits an old single-string name: first word = first name, the rest = last name. One word is used for both. */
export function splitFullName(full: string): PersonName {
  const parts = full.trim().split(/\s+/).filter(Boolean);
  const first = parts[0] ?? "";
  const rest = parts.slice(1).join(" ");
  return { firstName: first, lastName: rest || first };
}

/** Prisma select for the two name columns. */
export const NAME_SELECT = { firstName: true, lastName: true } as const;
