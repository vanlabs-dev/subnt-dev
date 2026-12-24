-- The figures of the whole network, one row for each figure of each pass.
CREATE TABLE network_figure (
    figure TEXT NOT NULL,
    block INTEGER NOT NULL REFERENCES pass (block) ON DELETE CASCADE,
    -- The exact chain integer (the TAO price is USD times 10^9), or NULL when blank.
    value INTEGER,
    status TEXT NOT NULL,
    reason TEXT,
    PRIMARY KEY (figure, block)
) WITHOUT ROWID;

-- The cascade from pass needs this.
CREATE INDEX network_figure_block ON network_figure (block);
