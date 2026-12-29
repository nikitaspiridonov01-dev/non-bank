-- Which AI services have connected by a user's link (/api/<secret>/mcp),
-- and when each of them was here last: {"claude": 1798560000}. The app shows
-- it, so that somebody who has just set one up sees whether it got through
-- before they ask it anything. What else a service says of itself isn't kept.
ALTER TABLE accesses ADD COLUMN linked TEXT;
