-- A link to everything one person shares with a friend who isn't on
-- Telegram: the friend opens it in a browser and sees what stands between
-- the two, and the splits it comes from.
--
-- It lives next to the links to single splits, so that one token never
-- means two things. For such a link `person` names the friend and
-- `split_id` is empty.
ALTER TABLE invites ADD COLUMN person TEXT;
CREATE INDEX idx_invites_person ON invites(owner, person) WHERE person IS NOT NULL;
