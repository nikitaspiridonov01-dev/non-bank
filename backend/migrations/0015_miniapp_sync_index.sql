-- Mini App: the look for news is cheap.
--
-- While the app is open it asks every half a minute what has changed. The
-- answer used to be worked out from every split the user has ever been in:
-- about ten rows read per split, each time, for nothing new. With this
-- index the question "which of my splits changed since then" reads only
-- the rows that did. Every change of a split stamps the rows of the people
-- in it with its moment (see packages/server/src/sync.ts).

CREATE INDEX idx_split_people_changed ON split_people(user_id, changed_at) WHERE user_id IS NOT NULL;
