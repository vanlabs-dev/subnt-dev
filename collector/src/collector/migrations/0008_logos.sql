-- The logo of each subnet, from the URL in its identity on chain.
CREATE TABLE logo (
    netuid INTEGER PRIMARY KEY,
    -- With the netuid, the subnet's identity.
    registered_at INTEGER NOT NULL,
    url TEXT NOT NULL,
    -- The last good logo in data/logos/. NULL when no fetch of this URL gave one.
    file TEXT,
    -- The last fetch, in milliseconds, whether it gave a logo or not.
    fetched_ms INTEGER NOT NULL
);
