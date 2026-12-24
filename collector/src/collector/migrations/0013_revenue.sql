-- The first block of each UTC day, to put the events of a block in a day.
CREATE TABLE day (
    start_ms INTEGER PRIMARY KEY,
    block INTEGER NOT NULL
);

-- Each complete UTC day whose Revenue TaoStats gave.
CREATE TABLE taostats_day (
    start_ms INTEGER PRIMARY KEY
);

-- A subnet with no row had no Revenue on that day.
CREATE TABLE taostats_revenue (
    start_ms INTEGER NOT NULL REFERENCES taostats_day (start_ms) ON DELETE CASCADE,
    netuid INTEGER NOT NULL,
    -- The first block of the day with Gamma activity, to tell two registrations of a netuid apart.
    first_block INTEGER NOT NULL,
    -- In rao.
    tao INTEGER NOT NULL,
    PRIMARY KEY (start_ms, netuid)
) WITHOUT ROWID;

-- The Liquidation ratio of TaoStats at a block, in percent.
CREATE TABLE taostats_ratio (
    netuid INTEGER NOT NULL,
    time_ms INTEGER NOT NULL,
    block INTEGER NOT NULL,
    ratio REAL NOT NULL,
    PRIMARY KEY (netuid, time_ms)
) WITHOUT ROWID;
