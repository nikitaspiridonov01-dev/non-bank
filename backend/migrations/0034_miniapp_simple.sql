-- Mini App: a group's debts in fewer transfers.
--
-- A group can put what its people owe each other another way: Ann owes Bob,
-- Bob owes Cy, so Ann pays Cy and Bob is out of it. Everyone pays or gets as
-- much as before on the whole (core's simplify.ts). That is a setting of the
-- group, one for everyone who sees it, like its name and its rule
-- (`groups.simple`), and it is on unless someone turns it off: also in the
-- groups that are there already.
--
-- What stands between two people is worked out by their apps, from the
-- splits each of them has, and the server has never added debts up. So each
-- app says what stands between its user and the others of a group
-- (`group_people.books`, as JSON: see `Books` of core), and the server makes
-- the plan of the group out of what they all say, whenever someone asks for
-- their groups. Nothing of the plan is kept.
--
-- The stamp makes every app read its groups again, and find the setting.
ALTER TABLE groups ADD COLUMN simple INTEGER NOT NULL DEFAULT 1;
ALTER TABLE group_people ADD COLUMN books TEXT;
UPDATE groups SET changed_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000;
