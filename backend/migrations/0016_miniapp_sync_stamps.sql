-- Mini App: what changed before the index of 0015 reaches everyone as well.
--
-- Since 0015 the look for news finds a changed split by the stamp on the
-- rows of the people in it. Saving a split always stamped them; deleting
-- one, bringing it back, and taking a wrong friend out of it stamped only
-- the split itself. A phone that had not looked since such a change would
-- never hear of it. Those splits are stamped with the moment of this
-- migration, so everyone in them is told once more, whenever they last
-- looked. On a database without such splits this changes nothing.

UPDATE split_people
   SET changed_at = CAST(strftime('%s', 'now') AS INTEGER) * 1000
 WHERE changed_at < (SELECT s.changed_at FROM splits s WHERE s.id = split_people.split_id);
