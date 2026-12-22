-- A name the user chose for themselves.
--
-- `name` is what friends see in splits and in the bot's messages. It comes
-- from Telegram and follows it on every visit, until the user types their
-- own: then `named` is 1 and the name stays as they wrote it.
ALTER TABLE users ADD COLUMN named INTEGER NOT NULL DEFAULT 0;
