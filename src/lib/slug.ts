/** "Castle Crawl II: Harder!" -> "castle-crawl-ii-harder" */
export function slugify(s: string): string {
  return s.toLowerCase().trim().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'item';
}

/** Slug derived from title, suffixed -2/-3/… until unique in the table. */
export async function uniqueSlug(db: D1Database, table: 'systems' | 'albums', title: string): Promise<string> {
  const base = slugify(title);
  let slug = base;
  for (let i = 2; await db.prepare(`SELECT 1 FROM ${table} WHERE slug = ?`).bind(slug).first(); i++) {
    slug = `${base}-${i}`;
  }
  return slug;
}
