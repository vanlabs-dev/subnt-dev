-- Each Spec that was seen, once for each chain.
CREATE TABLE spec (
    -- 'main' or 'testnet'.
    chain TEXT NOT NULL,
    spec INTEGER NOT NULL,
    seen_ms INTEGER NOT NULL,
    -- JSON: what differs from the committed fingerprint, as `changed`, `removed` and `added`.
    differs TEXT NOT NULL,
    -- 1 once an alert named the figures that it blanked.
    blanks_alerted INTEGER NOT NULL DEFAULT 0,
    PRIMARY KEY (chain, spec)
) WITHOUT ROWID;
