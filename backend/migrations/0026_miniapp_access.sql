-- A copy of the user's spending, for what they let read it: an AI they ask
-- about it, an automation on their phone, a spreadsheet. Their own expenses
-- are in their Telegram cloud, where only their app can read, so for as long
-- as they have this on the app writes a copy here.
--
-- The copy is locked before it leaves the phone, by the secret in the
-- address it is read at: /api/<secret>. That secret isn't kept here. There
-- is a hash of it, to find the copy by, and the parts of the copy, which
-- nobody can open without the address, us included.
CREATE TABLE accesses (
  user_id    INTEGER PRIMARY KEY,          -- one address for each user
  id         TEXT    NOT NULL UNIQUE,      -- the hash of the secret in it
  created_at INTEGER NOT NULL,
  synced_at  INTEGER,                      -- when the app said last that all of it is as it has it; NULL: it hasn't sent all of it yet
  read_at    INTEGER                       -- when it was read last, to a minute
);

CREATE TABLE access_parts (
  user_id INTEGER NOT NULL,
  part    TEXT    NOT NULL,                -- a month, "2026-12", or "about": names, rates and debts
  mark    TEXT    NOT NULL,                -- changes with what is in it, and doesn't tell what that is
  data    TEXT    NOT NULL,                -- locked
  PRIMARY KEY (user_id, part)
);
