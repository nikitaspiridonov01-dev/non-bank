-- Mini App: splits that make themselves. A repeating one ("rent, every 1st"),
-- or one planned for a day ahead.
--
-- The owner's app works out the moments, because only it knows their time
-- zone, and sends more of them whenever it is opened. If it never is again,
-- the moments run out and the plan rests until its owner is back: nothing
-- keeps charging people on behalf of someone who left.

CREATE TABLE plans (
  id         TEXT    PRIMARY KEY,          -- made by the app; the splits it makes are "<id>-<minute>"
  owner      INTEGER NOT NULL,             -- who set it up: the splits are made in their name
  rule       TEXT,                         -- how it repeats, as the app keeps it (JSON); null: once
  split      TEXT    NOT NULL,             -- the split to make, without its date (JSON)
  lines      TEXT,                         -- its receipt lines, or null
  moments    TEXT    NOT NULL,             -- [unix seconds, …] ascending, the ones still to come
  next_at    INTEGER NOT NULL,             -- the first of them; 0 when none is left
  made       INTEGER NOT NULL DEFAULT 0,   -- how many splits it has made
  attempts   INTEGER NOT NULL DEFAULT 0,   -- tries for next_at that went wrong
  created_at INTEGER NOT NULL,
  version    INTEGER NOT NULL              -- a save must name the version it was based on
);
CREATE INDEX idx_plans_owner ON plans(owner);
CREATE INDEX idx_plans_next  ON plans(next_at);
