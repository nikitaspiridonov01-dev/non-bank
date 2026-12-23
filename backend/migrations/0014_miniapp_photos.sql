-- Mini App: photos of receipts sent to the bot's chat, waiting to be opened
-- in the app. Only Telegram's handle of each is kept, never the picture, and
-- a day later the row goes. The app gets the picture through the Worker,
-- which asks Telegram for it with the bot's token.

CREATE TABLE photos (
  id         TEXT    PRIMARY KEY,          -- random; in the button under the bot's answer
  user_id    INTEGER NOT NULL,             -- who sent it: nobody else can open it
  album      TEXT    NOT NULL,             -- Telegram's media_group_id for photos sent together; else the id again
  files      TEXT    NOT NULL,             -- ["<file_id>", …], three at most: one receipt in parts
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX idx_photos_album ON photos(user_id, album);
CREATE INDEX idx_photos_created ON photos(created_at);
