export interface System {
  id: number;
  slug: string;
  name: string;
  tagline: string;
  cover_key: string | null;
  cover_class: string;
  is_archived: number;
  sort_order: number;
  album_count?: number;
}

export interface Album {
  id: number;
  system_id: number;
  slug: string;
  title: string;
  description: string;
  cover_key: string | null;
  cover_class: string;
  price_cents: number;
  is_published: number;
  is_wip: number;
  kind: string;
  created_at: string;
  published_at: string | null;
  track_count?: number;
  system_slug?: string;
  system_name?: string;
}

export interface Track {
  id: number;
  album_id: number;
  track_no: number;
  title: string;
  duration_s: number | null;
  price_cents: number;
  flac_key: string | null;
  mp3_key: string | null;
  preview_key: string | null;
  status: 'pending' | 'processing' | 'ready' | 'failed';
  error: string | null;
  ready_at?: string | null;
}

export interface User {
  id: number;
  google_sub: string;
  email: string;
  name: string;
  avatar: string;
  is_admin: number;
}

export interface CartItem {
  type: 'album' | 'track';
  id: number;
}

export function cents(c: number | null | undefined): string {
  return `$${((c ?? 0) / 100).toFixed(2)}`;
}

export function fmtDuration(s: number | null): string {
  if (s == null) return '--:--';
  const m = Math.floor(s / 60);
  const r = Math.round(s % 60);
  return `${m}:${String(r).padStart(2, '0')}`;
}

export function pad2(n: number): string {
  return String(n).padStart(2, '0');
}
