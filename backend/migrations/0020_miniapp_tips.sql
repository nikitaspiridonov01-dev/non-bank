-- Thanks in Telegram Stars: who sent how many, and when. `charge` is
-- Telegram's own name for the payment: with it the bot gives the Stars back
-- for the asking (/paysupport), and a payment that Telegram tells twice is
-- counted once. The rows go with the account.
CREATE TABLE tips (
  charge TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  stars INTEGER NOT NULL,
  paid_at INTEGER NOT NULL,
  refunded_at INTEGER
);
CREATE INDEX tips_user ON tips (user_id, paid_at);
