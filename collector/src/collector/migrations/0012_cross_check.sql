-- Each call to TaoStats, so that its budget holds after a restart.
CREATE TABLE taostats_call (
    time_ms INTEGER NOT NULL
);
CREATE INDEX taostats_call_time ON taostats_call (time_ms);

-- Each time that one TaoStats endpoint was compared with the chain.
CREATE TABLE cross_check (
    endpoint TEXT NOT NULL,
    time_ms INTEGER NOT NULL,
    -- The block of the TaoStats rows, at which the chain was read too.
    block INTEGER NOT NULL,
    PRIMARY KEY (endpoint, time_ms)
) WITHOUT ROWID;

-- What a Cross-check found to differ. Both values are in the chain's own unit.
CREATE TABLE conflict (
    endpoint TEXT NOT NULL,
    time_ms INTEGER NOT NULL,
    input TEXT NOT NULL,
    -- Both are 0 for a value of the whole network.
    netuid INTEGER NOT NULL,
    registered_at INTEGER NOT NULL,
    chain_value NOT NULL,
    taostats_value NOT NULL,
    PRIMARY KEY (endpoint, time_ms, input, netuid),
    FOREIGN KEY (endpoint, time_ms) REFERENCES cross_check (endpoint, time_ms) ON DELETE CASCADE
) WITHOUT ROWID;
