-- 'live' or 'backfilled'.
ALTER TABLE pass ADD COLUMN origin TEXT NOT NULL DEFAULT 'live';

-- The pass that stands for each half-hour slot. When the chain halts, one pass can stand for
-- many slots.
CREATE TABLE slot (
    slot_ms INTEGER PRIMARY KEY,
    block INTEGER NOT NULL REFERENCES pass (block) ON DELETE CASCADE
);

-- The cascade from pass needs this.
CREATE INDEX slot_block ON slot (block);
