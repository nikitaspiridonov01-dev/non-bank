-- Groups of friends: the flat, the trip, the office. They were lines in the
-- Telegram cloud of whoever made them, and nobody else could be in one. Here
-- others can: they come by a link and see the same group and its people. The
-- app brings the old ones over when it is opened, under the ids they had.
CREATE TABLE groups (
  id         TEXT    PRIMARY KEY,          -- made by the app, so a retry can't create a second one
  name       TEXT    NOT NULL,
  created_by INTEGER NOT NULL,             -- 0 for a deleted account
  created_at INTEGER NOT NULL,
  changed_at INTEGER NOT NULL              -- milliseconds: its name or its people, for the look the app takes every half a minute
);

-- Who is in a group, by the ids that people have in splits. `user_id` is
-- here once the person is on Telegram. `joined`: they see the group. Whoever
-- made it does from the start, the others once they have come by its link:
-- until then they are names in somebody's list.
CREATE TABLE group_people (
  group_id TEXT    NOT NULL,
  person   TEXT    NOT NULL,
  user_id  INTEGER,
  joined   INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (group_id, person)
) WITHOUT ROWID;
CREATE INDEX idx_group_people_user   ON group_people(user_id, group_id) WHERE user_id IS NOT NULL;
CREATE INDEX idx_group_people_person ON group_people(person);

-- The group someone has a split in, for each of the people in the split who
-- see a group of theirs in it: a group that only one of them has made for
-- themselves is nobody else's business, and one they all see is the same for
-- all of them. "~" before the id: they have left the group, or it is gone.
-- The split is free for another one then, but what was paid back in the old
-- one still counts there and nowhere else (packages/core/src/debts.ts).
ALTER TABLE split_people ADD COLUMN group_id TEXT;
CREATE INDEX idx_split_people_group ON split_people(group_id) WHERE group_id IS NOT NULL;

-- A link to a group, in place of one to a split: then `split_id` is ''.
ALTER TABLE invites ADD COLUMN group_id TEXT;
CREATE INDEX idx_invites_group ON invites(group_id, owner) WHERE group_id IS NOT NULL;
