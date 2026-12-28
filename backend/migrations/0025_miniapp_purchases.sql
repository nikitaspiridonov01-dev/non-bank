-- Payments with Apple Pay that come by themselves. After each of them the
-- iPhone runs an automation that its owner has set up once (in Apple's
-- Shortcuts), and that sends the name of the shop and the sum to an address
-- made for this user: /pay/<token>. Whoever knows the address can add a
-- payment, and can do nothing else with it.
CREATE TABLE phones (
  user_id    INTEGER PRIMARY KEY,          -- one address for each user, for every phone of theirs
  token      TEXT    NOT NULL UNIQUE,
  created_at INTEGER NOT NULL,
  heard_at   INTEGER,                      -- when anything came to it last, and what it was:
  heard      TEXT,                         -- "paid"; "trial": run by hand, with nothing paid; "bare": with no shop and no sum in it
  paid_at    INTEGER,                      -- when a payment came last,
  last       TEXT,                         -- a hash of what it said: a terminal that stutters has it told twice,
  last_id    TEXT,                         -- and the id it got
  quiet      INTEGER NOT NULL DEFAULT 0    -- 1: the bot doesn't write of every payment
);

-- What the app hasn't taken yet. The server can't add an expense: those are
-- in the user's Telegram cloud, where only their app can write. So a payment
-- waits here until the app looks for news, and is deleted once it has it.
CREATE TABLE purchases (
  id      TEXT    PRIMARY KEY,             -- and the id of the expense it becomes
  user_id INTEGER NOT NULL,
  shop    TEXT    NOT NULL,
  sum     TEXT    NOT NULL,                -- as the phone wrote it: "RSD 1,240.00"; empty when it didn't say
  paid_at INTEGER NOT NULL,
  dropped INTEGER NOT NULL DEFAULT 0       -- 1: the user doesn't want it, also when it is an expense already
);
CREATE INDEX idx_purchases_user ON purchases(user_id, paid_at);
CREATE INDEX idx_purchases_paid ON purchases(paid_at);
