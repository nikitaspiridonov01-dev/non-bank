-- Thanks in Telegram Stars: who sent how many, and when. `charge` is
-- Telegram's own name for the payment: with it a payment that Telegram tells
-- twice is counted once, and whoever runs the bot can give the Stars back by
-- hand (refundStarPayment), which is what refunded_at is for. The rows go
-- with the account.
CREATE TABLE tips (
  charge TEXT PRIMARY KEY,
  user_id INTEGER NOT NULL,
  stars INTEGER NOT NULL,
  paid_at INTEGER NOT NULL,
  refunded_at INTEGER
);
CREATE INDEX tips_user ON tips (user_id, paid_at);
