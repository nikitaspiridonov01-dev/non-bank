-- Mini App: the rule of a group is each one's own, and what it takes is no
-- longer written down.
--
-- Until now a group had one rule for everyone in it (0029), and the server
-- wrote the group into every split the rule took. A rule only ever filled an
-- empty place then: nothing left a group when its rule was switched off.
--
-- From here on the rule belongs to each person who sees the group. It says
-- which splits *they* have in it, it holds at every moment, and nobody else's
-- list follows it: with another rule, splits come into the group and leave
-- it by themselves. So where a split stands is worked out by the app
-- (packages/core/src/rules.ts), and only two things are kept here: the rule,
-- with each person of the group, and what a hand has said of a split
-- (`split_people.group_id`).
--
-- Everyone who sees a group begins with the rule it had.
ALTER TABLE group_people ADD COLUMN rule TEXT NOT NULL DEFAULT 'marked';

UPDATE group_people
   SET rule = (SELECT g.rule FROM groups g WHERE g.id = group_people.group_id)
 WHERE joined = 1 AND group_id IN (SELECT id FROM groups WHERE rule IN ('exact', 'inside'));

-- What was written into a split for a group whose rule takes that split
-- anyway is not a hand's word: it goes. The split stays where it is, by the
-- rule, and leaves with it. What stands in a group that no rule would have
-- brought it into was put there by a hand, and stays as said. The stamp makes
-- every app read these splits again.
--
-- `groups.rule` and `splits.apart` are read no more: a split that a hand
-- kept out of groups is one like any other again.
UPDATE split_people
   SET group_id = NULL, changed_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000
 WHERE group_id IS NOT NULL AND gone = 0
   AND EXISTS (SELECT 1 FROM splits s WHERE s.id = split_people.split_id AND s.kind = 'expense')
   AND (SELECT count(DISTINCT coalesce('u' || sp.user_id, sp.person)) FROM split_people sp
         WHERE sp.split_id = split_people.split_id AND sp.gone = 0) > 1
   AND EXISTS (
         SELECT 1 FROM groups g
          WHERE g.id = split_people.group_id AND g.rule IN ('exact', 'inside')
            -- Nobody in the split who is not of the group.
            AND NOT EXISTS (
                  SELECT 1 FROM split_people sp
                   WHERE sp.split_id = split_people.split_id AND sp.gone = 0
                     AND NOT EXISTS (SELECT 1 FROM group_people gp
                                      WHERE gp.group_id = g.id AND (gp.person = sp.person OR gp.user_id = sp.user_id)))
            -- And, for a group that takes only what all of its people share, nobody of it who is not in the split.
            AND (g.rule = 'inside' OR NOT EXISTS (
                  SELECT 1 FROM group_people gp
                   WHERE gp.group_id = g.id
                     AND NOT EXISTS (SELECT 1 FROM split_people sp
                                      WHERE sp.split_id = split_people.split_id AND sp.gone = 0
                                        AND (gp.person = sp.person OR gp.user_id = sp.user_id)))));
