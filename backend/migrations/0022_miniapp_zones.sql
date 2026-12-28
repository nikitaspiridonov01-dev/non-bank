-- The time zone a user's phone is in, by its name ("Europe/Belgrade"), as
-- the app says it with every call. A link to a split is shown with a picture
-- (packages/server/src/cards.ts), and there is a day on it: at one in the
-- morning in Belgrade it is still yesterday by UTC. Without it the picture
-- has no day. It goes with the account when that is deleted.
ALTER TABLE users ADD COLUMN zone TEXT;
