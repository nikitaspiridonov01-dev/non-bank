-- Telegram Mini App: shared splits.
--
-- Unlike the iPhone app, where the server only relays encrypted deliveries,
-- the Mini App keeps splits here: this is their only copy. Amounts are whole
-- minor units (cents). Times are unix seconds, except `changed_at`
-- (milliseconds), which clients use as a sync cursor.
--
-- Ids of people in splits: "u<telegram id>" for a Telegram user, "p<random>"
-- for someone known only by a name until they join. Used by packages/server.

CREATE TABLE users (
  id         INTEGER PRIMARY KEY,          -- Telegram user id
  name       TEXT    NOT NULL,             -- as in Telegram, refreshed on every visit
  lang       TEXT    NOT NULL DEFAULT 'en',
  can_write  INTEGER NOT NULL DEFAULT 0,   -- let the bot send messages
  created_at INTEGER NOT NULL,
  seen_at    INTEGER NOT NULL
);

-- People someone added by name. `user_id` appears when the person opens an
-- invite and says "that's me".
CREATE TABLE people (
  id         TEXT    PRIMARY KEY,
  owner      INTEGER NOT NULL,             -- who added them; 0 for a deleted account
  name       TEXT    NOT NULL,
  user_id    INTEGER,
  ios_id     TEXT,                         -- their id in the iPhone app, for imports
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_people_owner ON people(owner);
CREATE INDEX idx_people_user  ON people(user_id) WHERE user_id IS NOT NULL;
CREATE UNIQUE INDEX idx_people_ios ON people(owner, ios_id) WHERE ios_id IS NOT NULL;

CREATE TABLE splits (
  id         TEXT    PRIMARY KEY,          -- made by the client, so a retry can't create a second one
  kind       TEXT    NOT NULL,             -- expense | payback
  mode       TEXT    NOT NULL,             -- equal | amounts | items
  title      TEXT    NOT NULL,
  emoji      TEXT    NOT NULL,
  category   TEXT    NOT NULL,
  note       TEXT    NOT NULL DEFAULT '',
  currency   TEXT    NOT NULL,
  total      INTEGER NOT NULL,
  date       INTEGER NOT NULL,
  members    TEXT    NOT NULL,             -- [{"id","paid","owed"}], both columns add up to total
  lines      TEXT,                         -- receipt lines, or null
  created_by INTEGER NOT NULL,
  created_at INTEGER NOT NULL,
  updated_by INTEGER NOT NULL,
  changed_at INTEGER NOT NULL,
  version    INTEGER NOT NULL,             -- a save must name the version it was based on
  write_id   TEXT    NOT NULL,             -- ties the other rows of a save to this one
  deleted_at INTEGER
);

-- Who sees a split. A row stays with gone = 1 after someone is taken out, so
-- their app learns to drop it.
CREATE TABLE split_people (
  split_id   TEXT    NOT NULL,
  person     TEXT    NOT NULL,
  user_id    INTEGER,
  gone       INTEGER NOT NULL DEFAULT 0,
  changed_at INTEGER NOT NULL,
  PRIMARY KEY (split_id, person)
) WITHOUT ROWID;
CREATE INDEX idx_split_people_user   ON split_people(user_id, split_id) WHERE user_id IS NOT NULL;
CREATE INDEX idx_split_people_person ON split_people(person);

-- History of a split: who changed what.
CREATE TABLE changes (
  split_id TEXT    NOT NULL,
  version  INTEGER NOT NULL,
  at       INTEGER NOT NULL,
  by_user  INTEGER NOT NULL,
  kind     TEXT    NOT NULL,               -- created | edited | deleted | restored
  diff     TEXT    NOT NULL DEFAULT '[]',  -- [[field, before, after], …]
  PRIMARY KEY (split_id, version)
) WITHOUT ROWID;

-- Links that let someone in. The token is the only secret: it is random,
-- expires, and can be replaced without touching the split.
CREATE TABLE invites (
  token      TEXT    PRIMARY KEY,
  owner      INTEGER NOT NULL,
  split_id   TEXT    NOT NULL,
  created_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX idx_invites_split ON invites(split_id, owner);

-- Moments when the bot writes to someone about their own planned expenses.
-- Only a title: amounts stay in the user's Telegram storage.
CREATE TABLE reminders (
  user_id INTEGER NOT NULL,
  id      TEXT    NOT NULL,
  emoji   TEXT    NOT NULL,
  text    TEXT    NOT NULL,
  moments TEXT    NOT NULL,                -- [unix seconds, …]
  next_at INTEGER NOT NULL,                -- the first of them still ahead
  PRIMARY KEY (user_id, id)
) WITHOUT ROWID;
CREATE INDEX idx_reminders_next ON reminders(next_at);

-- Messages waiting to be sent. One row per person and subject: several quick
-- edits of a split become one message.
CREATE TABLE outbox (
  key      TEXT    PRIMARY KEY,            -- "<user>:<subject>"
  user_id  INTEGER NOT NULL,
  kind     TEXT    NOT NULL,
  ref      TEXT    NOT NULL,               -- split id, person id or the text itself (JSON)
  actor    INTEGER NOT NULL DEFAULT 0,     -- who caused it
  send_at  INTEGER NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_outbox_send ON outbox(send_at);

-- "Not more often than": key → free again at.
CREATE TABLE limits (
  key   TEXT    PRIMARY KEY,
  until INTEGER NOT NULL
);

-- Product statistics: counts by day, nothing about people.
CREATE TABLE stats (
  day   TEXT    NOT NULL,                  -- YYYY-MM-DD, UTC
  event TEXT    NOT NULL,
  n     INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (day, event)
) WITHOUT ROWID;
