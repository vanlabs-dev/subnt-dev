-- What an owner did with the alpha it holds on its own subnet, from the events of each block that a
-- live pass read. The owner itself is never stored.
CREATE TABLE owner_event (
    block INTEGER NOT NULL REFERENCES event_block (block) ON DELETE CASCADE,
    -- Its place among all the events of the block.
    position INTEGER NOT NULL,
    netuid INTEGER NOT NULL,
    -- 'sale', 'transfer', 'collateral', 'burn' or 'changed', when the subnet got another owner.
    kind TEXT NOT NULL,
    -- In rao. It is 0 for a change of owner.
    alpha INTEGER NOT NULL,
    PRIMARY KEY (block, position, netuid)
) WITHOUT ROWID;

-- Each Buying long or short that opened or closed.
CREATE TABLE leverage_event (
    block INTEGER NOT NULL REFERENCES event_block (block) ON DELETE CASCADE,
    position INTEGER NOT NULL,
    netuid INTEGER NOT NULL,
    -- 'long_opened', 'long_closed', 'short_opened' or 'short_closed'.
    kind TEXT NOT NULL,
    -- In percent of the Pool before the block.
    pool_share REAL NOT NULL,
    -- How far the alpha price moved in the block, in percent.
    price_change REAL NOT NULL,
    PRIMARY KEY (block, position)
) WITHOUT ROWID;
