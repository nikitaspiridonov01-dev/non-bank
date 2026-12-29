-- iPhones whose payments come by a shortcut that was given along ready-made.
-- Such a shortcut is the same one for everybody, so there is no address in it
-- (`phones`, 0025). Run by hand for the first time, it is given something to
-- go by, keeps that on the phone and opens the app with it; whoever is there
-- says that the phone is theirs. From then on it sends that along with every
-- payment.
--
-- What is known of the payments stays in `phones`, one row for each user:
-- they are one list, whichever way they came.
CREATE TABLE phone_links (
  token     TEXT    PRIMARY KEY,           -- what the phone goes by: a secret, as the address is
  user_id   INTEGER NOT NULL,
  joined_at INTEGER NOT NULL
);
CREATE INDEX idx_phone_links_user ON phone_links(user_id, joined_at);
