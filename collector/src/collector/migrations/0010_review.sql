-- The pallet files that differ between the Subtensor tags of two Specs, once both tags exist.
CREATE TABLE tag_diff (
    -- The Reviewed spec at the time.
    base INTEGER NOT NULL,
    spec INTEGER NOT NULL,
    -- JSON: a list of paths.
    paths TEXT NOT NULL,
    PRIMARY KEY (base, spec)
) WITHOUT ROWID;

-- What a pass past the Reviewed spec read, to work out its figures again after the review. It is
-- dropped then. Every account in it is a number.
CREATE TABLE kept_reading (
    block INTEGER PRIMARY KEY REFERENCES pass (block) ON DELETE CASCADE,
    readings BLOB NOT NULL
);
