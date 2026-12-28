-- When something was bought, as its receipt says: "2026-12-24", or with the
-- time where one is printed, "2026-12-24T19:42", by the clock of the shop. It
-- is shown with the receipt and nowhere else: the date of the split stays
-- the one that people choose. Null where there is no receipt, or it doesn't say.
ALTER TABLE splits ADD COLUMN bought TEXT;
