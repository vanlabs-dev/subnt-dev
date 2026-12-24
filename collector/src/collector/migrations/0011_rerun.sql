-- When a request last read the pass again. NULL for one that was read once.
ALTER TABLE pass ADD COLUMN rerun_ms INTEGER;
