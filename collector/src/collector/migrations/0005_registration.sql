-- The time of each block that a subnet was registered at, read once from an archive node.
CREATE TABLE registration (
    block INTEGER PRIMARY KEY,
    time_ms INTEGER NOT NULL
);
