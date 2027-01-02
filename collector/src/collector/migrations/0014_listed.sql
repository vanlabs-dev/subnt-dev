-- The price and lending changes that put a subnet in Changed in each live pass, for the next pass
-- to hold.
CREATE TABLE listed_move (
    netuid INTEGER NOT NULL,
    registered_at INTEGER NOT NULL,
    -- 'price', 'shorts' or 'longs'.
    move TEXT NOT NULL,
    block INTEGER NOT NULL REFERENCES pass (block) ON DELETE CASCADE,
    -- 1 for a move up, 0 for one down.
    is_up INTEGER NOT NULL,
    PRIMARY KEY (netuid, registered_at, move, block)
) WITHOUT ROWID;

-- The cascade from pass needs this, and so does the next pass.
CREATE INDEX listed_move_block ON listed_move (block);
