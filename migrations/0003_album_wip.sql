-- "Work in progress" albums: visible and songs purchasable,
-- but the album itself can't be bought as a unit yet.
ALTER TABLE albums ADD COLUMN is_wip INTEGER NOT NULL DEFAULT 0;
