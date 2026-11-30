// URL slugs for kitchen pages (/cooks/mazaq-khatoon). Arabic names get a transliteration-free
// fallback: the cook may type a Latin slug; otherwise "kitchen-<id>" is used.
export function slugify(input: string): string {
  const s = input
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9\s-]/g, "")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
  return s;
}

export function fallbackSlug(id: number): string {
  return `kitchen-${id}`;
}
