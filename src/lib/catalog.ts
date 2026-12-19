import type { Album, System, Track } from './types';

export async function listSystems(db: D1Database, includeArchived = false): Promise<System[]> {
  const { results } = await db
    .prepare(
      `SELECT systems.*,
              (SELECT COUNT(*) FROM albums a WHERE a.system_id = systems.id AND a.is_published = 1) AS album_count
       FROM systems ${includeArchived ? '' : 'WHERE is_archived = 0'} ORDER BY sort_order`
    )
    .all<System>();
  return results;
}

export async function getSystem(db: D1Database, slug: string): Promise<System | null> {
  return db.prepare('SELECT * FROM systems WHERE slug = ? AND is_archived = 0').bind(slug).first<System>();
}

export async function listAlbums(db: D1Database, systemSlug?: string): Promise<Album[]> {
  const sql = `
    SELECT a.*, s.slug AS system_slug, s.name AS system_name,
           (SELECT COUNT(*) FROM tracks t WHERE t.album_id = a.id AND t.status = 'ready') AS track_count
    FROM albums a JOIN systems s ON s.id = a.system_id
    WHERE a.is_published = 1 AND s.is_archived = 0 ${systemSlug ? 'AND s.slug = ?' : ''}
    ORDER BY CASE WHEN a.kind = 'singles' THEN 1 ELSE 0 END,
             COALESCE(a.published_at, a.created_at) DESC`;
  const stmt = db.prepare(sql);
  const { results } = await (systemSlug ? stmt.bind(systemSlug) : stmt).all<Album>();
  return results;
}

/** Recompute an album's price: sum of song prices, minus $1 when it has 3+ songs. */
export async function syncAlbumPrice(db: D1Database, albumId: number): Promise<void> {
  await db
    .prepare(
      `UPDATE albums SET price_cents = (
         SELECT MAX(0, COALESCE(SUM(price_cents), 0) - CASE WHEN COUNT(*) > 2 THEN 100 ELSE 0 END)
         FROM tracks WHERE tracks.album_id = albums.id AND tracks.status != 'archived'
       ) WHERE id = ?`
    )
    .bind(albumId)
    .run();
}

/** A published album freezes once a customer has bought it as a unit. */
export async function albumLocked(db: D1Database, albumId: number): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT 1 FROM order_items oi JOIN orders o ON o.id = oi.order_id
       WHERE oi.item_type = 'album' AND oi.album_id = ? AND o.status = 'paid' LIMIT 1`
    )
    .bind(albumId)
    .first();
  return row !== null;
}

/** Newest purchasable tracks across the whole store, for the home page. */
export async function latestTracks(db: D1Database, limit = 5): Promise<(Track & { album_title: string; album_slug: string })[]> {
  const { results } = await db
    .prepare(
      `SELECT t.*, a.title AS album_title, a.slug AS album_slug
       FROM tracks t
       JOIN albums a ON a.id = t.album_id
       JOIN systems s ON s.id = a.system_id
       WHERE t.status = 'ready' AND a.is_published = 1 AND s.is_archived = 0
       ORDER BY MAX(COALESCE(t.ready_at, t.created_at), COALESCE(a.published_at, a.created_at)) DESC,
                t.album_id DESC, t.track_no
       LIMIT ?`
    )
    .bind(limit)
    .all<Track & { album_title: string; album_slug: string }>();
  return results;
}

export async function getAlbum(db: D1Database, slug: string): Promise<Album | null> {
  return db
    .prepare(
      `SELECT a.*, s.slug AS system_slug, s.name AS system_name
       FROM albums a JOIN systems s ON s.id = a.system_id WHERE a.slug = ?`
    )
    .bind(slug)
    .first<Album>();
}

export async function listTracks(db: D1Database, albumId: number, readyOnly = true): Promise<Track[]> {
  const { results } = await db
    .prepare(
      `SELECT * FROM tracks WHERE album_id = ? ${readyOnly ? "AND status = 'ready'" : ''} ORDER BY track_no`
    )
    .bind(albumId)
    .all<Track>();
  return results;
}

/** Does this user own the track (directly, or via its album)? */
export async function ownsTrack(db: D1Database, userId: number, trackId: number): Promise<boolean> {
  const row = await db
    .prepare(
      `SELECT 1 FROM entitlements e
       LEFT JOIN tracks t ON t.id = e.track_id
       WHERE e.user_id = ? AND (e.track_id = ? OR e.album_id = (SELECT album_id FROM tracks WHERE id = ?))
       LIMIT 1`
    )
    .bind(userId, trackId, trackId)
    .first();
  return row !== null;
}

export interface LibraryRow {
  album_id: number | null;
  track_id: number | null;
  title: string;
  album_title: string | null;
  album_slug: string | null;
  system_name: string | null;
  created_at: string;
}

/** Everything a user owns, shaped for the library page. */
export async function library(db: D1Database, userId: number): Promise<LibraryRow[]> {
  const { results } = await db
    .prepare(
      `SELECT e.album_id, e.track_id, e.created_at,
              t.title, a2.title AS album_title, a2.slug AS album_slug, s.name AS system_name
       FROM entitlements e
       LEFT JOIN tracks t ON t.id = e.track_id
       LEFT JOIN albums a ON a.id = e.album_id
       LEFT JOIN albums a2 ON a2.id = COALESCE(t.album_id, e.album_id)
       LEFT JOIN systems s ON s.id = a2.system_id
       WHERE e.user_id = ?
       ORDER BY e.created_at DESC`
    )
    .bind(userId)
    .all<LibraryRow>();
  // Album-level entitlements expand to their tracks
  const expanded: LibraryRow[] = [];
  for (const r of results) {
    if (r.album_id && !r.track_id) {
      const { results: tracks } = await db
        .prepare("SELECT id AS track_id, title FROM tracks WHERE album_id = ? AND status IN ('ready', 'archived') ORDER BY track_no")
        .bind(r.album_id)
        .all<{ track_id: number; title: string }>();
      for (const t of tracks) {
        expanded.push({ ...r, track_id: t.track_id, title: t.title });
      }
    } else {
      expanded.push(r);
    }
  }
  return expanded;
}
