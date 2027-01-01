-- Mini App: the rule of a group is the group's again, one for everyone in it.
--
-- For a while each one who saw a group had a rule of their own for it (0030,
-- `group_people.rule`). That made two lists of one group: what stood in it
-- for one of its people was outside of it for another, and so was what the
-- two owed each other there. From here on a group has one rule
-- (`groups.rule`, the column of 0029). Whoever sees the group may set
-- another, like its name, and it is another one for all of them then.
--
-- Where the people of a group had different rules, the widest of them is the
-- group's: nobody loses a split from a group by this step, and someone whose
-- own rule was narrower finds more in the group than before. Between two
-- people 'exact' and 'inside' take the same.
--
-- `group_people.rule` is read no more. The stamp makes every app read its
-- groups again.
UPDATE groups
   SET rule = CASE
         WHEN EXISTS (SELECT 1 FROM group_people gp WHERE gp.group_id = groups.id AND gp.joined = 1 AND gp.rule = 'inside') THEN 'inside'
         WHEN EXISTS (SELECT 1 FROM group_people gp WHERE gp.group_id = groups.id AND gp.joined = 1 AND gp.rule = 'exact') THEN 'exact'
         ELSE 'marked' END,
       changed_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000;
