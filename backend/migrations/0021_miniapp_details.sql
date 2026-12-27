-- Where to pay a user: a few lines they wrote themselves, a phone number or
-- an account or whatever works for them. Everyone they share a split with,
-- and everyone who has them as a friend, sees it next to their name: that
-- is what they wrote it for. `details_at` is when they last wrote it, or
-- looked at it and said that it is still right: the app asks when someone
-- adds them to a split after that. Both go with the account when that is
-- deleted.
ALTER TABLE users ADD COLUMN details TEXT;
ALTER TABLE users ADD COLUMN details_at INTEGER;
