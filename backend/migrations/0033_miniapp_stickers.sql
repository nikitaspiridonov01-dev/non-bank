-- The set of stickers with a user's own cat, by its name at Telegram
-- ("cat_…_by_<the bot>"), once the bot has made it
-- (packages/server/src/stickers.ts): whoever asks again gets the link to the
-- same set, not a second one. It goes with the account when that is deleted;
-- the stickers themselves are the user's own, at Telegram, and stay.
ALTER TABLE users ADD COLUMN stickers TEXT;
