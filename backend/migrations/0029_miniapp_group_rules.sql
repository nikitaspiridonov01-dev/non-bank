-- Mini App: splits that come into a group by themselves.
--
-- A group can have a rule (packages/core/src/rules.ts). 'marked': only the
-- splits that are said to be of it are, as it has been. 'exact': whatever is
-- shared by exactly its people is of it by itself. 'inside': whatever is
-- shared between people of it, with nobody from outside. The rule is the
-- group's: everyone who sees the group has the same one, and may change it.
ALTER TABLE groups ADD COLUMN rule TEXT NOT NULL DEFAULT 'marked';

-- Somebody has said by hand that this split is of no group: taken it out of
-- one, or kept it out of the one its people would have brought it into. The
-- rules leave it alone from then on. A hand can still put it into a group.
ALTER TABLE splits ADD COLUMN apart INTEGER NOT NULL DEFAULT 0;
