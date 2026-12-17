-- Bind the fragment independently of translations updated during the lifetime of a gift.
ALTER TABLE gift ADD COLUMN content_hash TEXT;
