-- The user's own switch for the bot's messages.
--
-- `can_write` is what Telegram allows: it comes back whenever Telegram says
-- so, which it does on every visit of someone who once started the bot. A
-- "no" from the user's settings kept there turned itself into a "yes" again
-- the next time they opened the app. This stays as the user set it.
ALTER TABLE users ADD COLUMN muted INTEGER NOT NULL DEFAULT 0;
