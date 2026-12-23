CREATE TABLE pass (
    block INTEGER PRIMARY KEY,
    block_hash TEXT NOT NULL,
    time_ms INTEGER NOT NULL,
    spec INTEGER NOT NULL,
    commit_id TEXT NOT NULL
);

-- A Subnet is a netuid plus its registration block, so a netuid registered again never joins
-- the old history.
CREATE TABLE subnet_pass (
    netuid INTEGER NOT NULL,
    registered_at INTEGER NOT NULL,
    block INTEGER NOT NULL REFERENCES pass (block) ON DELETE CASCADE,
    name TEXT,
    PRIMARY KEY (netuid, registered_at, block)
) WITHOUT ROWID;

CREATE TABLE figure (
    netuid INTEGER NOT NULL,
    registered_at INTEGER NOT NULL,
    figure TEXT NOT NULL,
    block INTEGER NOT NULL REFERENCES pass (block) ON DELETE CASCADE,
    -- The exact chain integer (rao), or NULL when blank.
    value INTEGER,
    status TEXT NOT NULL,
    reason TEXT,
    PRIMARY KEY (netuid, registered_at, figure, block)
) WITHOUT ROWID;

-- The cascade from pass needs these. The primary keys put block last.
CREATE INDEX subnet_pass_block ON subnet_pass (block);
CREATE INDEX figure_block ON figure (block);
-- Edited.
