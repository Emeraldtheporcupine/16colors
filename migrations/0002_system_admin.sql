-- Systems gain cover art + archive flag for admin management.
ALTER TABLE systems ADD COLUMN cover_key TEXT;
ALTER TABLE systems ADD COLUMN is_archived INTEGER NOT NULL DEFAULT 0;
