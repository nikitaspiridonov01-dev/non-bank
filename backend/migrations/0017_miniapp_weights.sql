-- Mini App: a split remembers how its shares were given.
--
-- Shares of a split "by amounts" can be typed as percent or as parts. The
-- amounts they come to are in `members`, as before, and stay the truth.
-- This keeps what was typed: {"unit": "percent" | "parts", "of": {person:
-- number}}, percent in hundredths. With it the split opens for changes the
-- way it was made, and the amounts follow a new total. Null for splits
-- whose shares were given as amounts.

ALTER TABLE splits ADD COLUMN weights TEXT;
