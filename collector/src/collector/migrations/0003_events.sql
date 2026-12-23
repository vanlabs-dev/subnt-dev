-- Each block whose events were read, so that a missed one shows as a hole.
CREATE TABLE event_block (
    block INTEGER PRIMARY KEY
);

CREATE TABLE gamma_event (
    block INTEGER NOT NULL REFERENCES event_block (block) ON DELETE CASCADE,
    -- Its place among all the events of the block.
    position INTEGER NOT NULL,
    -- 'GammaMinted' or 'GammaEmissionMinted'.
    event TEXT NOT NULL,
    -- The subnet a user minted on, or the one that gave its emission.
    netuid INTEGER NOT NULL,
    -- The subnet that received the emission, or NULL for a user's mint.
    target INTEGER,
    -- The TAO paid, in rao. It is 0 for a mint paid with stake.
    tao INTEGER NOT NULL,
    PRIMARY KEY (block, position)
) WITHOUT ROWID;

-- The gaps at the last look, to tell how long each has been open.
CREATE TABLE gap (
    -- 'passes', from slot to slot in ms, or 'events', from block to block.
    kind TEXT NOT NULL,
    first INTEGER NOT NULL,
    last INTEGER NOT NULL,
    found_ms INTEGER NOT NULL,
    alerted INTEGER NOT NULL,
    PRIMARY KEY (kind, first)
) WITHOUT ROWID;
