-- Release timestamps: when content went live, vs when rows/files were uploaded.
-- albums.published_at is stamped on the draft->published transition (cleared on unpublish);
-- tracks.ready_at is stamped when transcoding finishes. A track's effective release
-- time is max(ready_at, its album's published_at).
ALTER TABLE albums ADD COLUMN published_at TEXT;
ALTER TABLE tracks ADD COLUMN ready_at TEXT;

-- Backfill: upload time is the best available estimate for existing rows.
UPDATE albums SET published_at = created_at WHERE is_published = 1 AND published_at IS NULL;
UPDATE tracks SET ready_at = created_at WHERE status = 'ready' AND ready_at IS NULL;
