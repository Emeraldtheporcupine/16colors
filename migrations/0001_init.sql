-- 16 Colors schema v1

CREATE TABLE IF NOT EXISTS systems (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  tagline TEXT DEFAULT '',
  cover_class TEXT DEFAULT 'c1',
  sort_order INTEGER DEFAULT 0
);

CREATE TABLE IF NOT EXISTS albums (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  system_id INTEGER NOT NULL REFERENCES systems(id),
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  cover_key TEXT,                 -- R2 key for cover image; NULL = checkerboard tile
  cover_class TEXT DEFAULT 'c1',
  price_cents INTEGER NOT NULL DEFAULT 0,
  is_published INTEGER NOT NULL DEFAULT 0,
  kind TEXT NOT NULL DEFAULT 'game',  -- 'game' | 'theme' (future filtering)
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS tracks (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  album_id INTEGER NOT NULL REFERENCES albums(id),
  track_no INTEGER NOT NULL,
  title TEXT NOT NULL,
  duration_s REAL,
  price_cents INTEGER NOT NULL DEFAULT 99,
  flac_key TEXT,                  -- R2 key, e.g. flac/12.flac
  mp3_key TEXT,
  preview_key TEXT,               -- R2 key for 15s preview mp3
  status TEXT NOT NULL DEFAULT 'pending', -- pending|processing|ready|failed
  error TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_tracks_album_no ON tracks(album_id, track_no);

CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  google_sub TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL,
  name TEXT DEFAULT '',
  avatar TEXT DEFAULT '',
  is_admin INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,            -- opaque token
  user_id INTEGER NOT NULL REFERENCES users(id),
  expires_at TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id);

CREATE TABLE IF NOT EXISTS orders (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'pending', -- pending|paid|failed
  stripe_session_id TEXT UNIQUE,
  total_cents INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS order_items (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  order_id INTEGER NOT NULL REFERENCES orders(id),
  item_type TEXT NOT NULL,        -- 'album' | 'track'
  album_id INTEGER REFERENCES albums(id),
  track_id INTEGER REFERENCES tracks(id),
  price_cents INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_order_items_order ON order_items(order_id);

CREATE TABLE IF NOT EXISTS entitlements (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users(id),
  album_id INTEGER REFERENCES albums(id),
  track_id INTEGER REFERENCES tracks(id),
  order_id INTEGER REFERENCES orders(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  CHECK ((album_id IS NOT NULL) OR (track_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS idx_entitlements_user ON entitlements(user_id);
CREATE INDEX IF NOT EXISTS idx_entitlements_track ON entitlements(track_id);
CREATE INDEX IF NOT EXISTS idx_entitlements_album ON entitlements(album_id);

CREATE TABLE IF NOT EXISTS jobs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  track_id INTEGER NOT NULL REFERENCES tracks(id),
  type TEXT NOT NULL DEFAULT 'transcode',
  status TEXT NOT NULL DEFAULT 'queued',  -- queued|processing|done|failed
  gh_run_id TEXT,
  detail TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_jobs_track ON jobs(track_id);
