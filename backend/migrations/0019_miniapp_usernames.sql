-- The @username of a user in Telegram, without the @, for those who have one.
--
-- A friend who owes them can open Telegram's own form for sending money with
-- it: that form takes a username, not an id. It follows Telegram on every
-- visit, like the name, and goes with the account when that is deleted.
ALTER TABLE users ADD COLUMN username TEXT;
