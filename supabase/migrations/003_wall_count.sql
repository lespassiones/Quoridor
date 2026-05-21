-- Add configurable wall count to games and matchmaking queue
ALTER TABLE games ADD COLUMN IF NOT EXISTS wall_count INTEGER NOT NULL DEFAULT 10;
ALTER TABLE matchmaking_queue ADD COLUMN IF NOT EXISTS wall_count INTEGER NOT NULL DEFAULT 10;
