-- The Turning points and Red signals that fired in each live pass.
CREATE TABLE signal (
    netuid INTEGER NOT NULL,
    registered_at INTEGER NOT NULL,
    -- 'turning' or 'red'.
    kind TEXT NOT NULL,
    name TEXT NOT NULL,
    block INTEGER NOT NULL REFERENCES pass (block) ON DELETE CASCADE,
    -- The figures that made it fire, in words, or NULL for a flag.
    detail TEXT,
    PRIMARY KEY (netuid, registered_at, name, block)
) WITHOUT ROWID;

-- The cascade from pass needs this.
CREATE INDEX signal_block ON signal (block);
