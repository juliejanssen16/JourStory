BEGIN;
CREATE TABLE jourstory.post_carousel_photos(
 post text NOT NULL REFERENCES jourstory.posts(id) ON DELETE CASCADE,
 position smallint NOT NULL CHECK(position BETWEEN 2 AND 5),
 image_key text NOT NULL UNIQUE CHECK(image_key ~ '^posts/[a-f0-9-]{36}$'),
 alt text NOT NULL CHECK(length(btrim(alt)) BETWEEN 1 AND 220),
 PRIMARY KEY(post,position)
);
ALTER TABLE jourstory.post_carousel_photos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON jourstory.post_carousel_photos FROM PUBLIC,anon,authenticated;
-- The first image remains on the original post, preserving single-photo reads.
CREATE FUNCTION jourstory.carousel_requires_cover() RETURNS trigger LANGUAGE plpgsql SET search_path=jourstory,pg_catalog AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM jourstory.posts WHERE id=NEW.post AND image_key IS NOT NULL) THEN
  RAISE EXCEPTION 'A photo carousel requires a cover photo.';
 END IF;
 RETURN NEW;
END $$;
CREATE TRIGGER carousel_requires_cover BEFORE INSERT OR UPDATE ON jourstory.post_carousel_photos FOR EACH ROW EXECUTE FUNCTION jourstory.carousel_requires_cover();
CREATE TRIGGER carousel_queue_deleted_photo AFTER DELETE ON jourstory.post_carousel_photos FOR EACH ROW EXECUTE FUNCTION jourstory.queue_removed_media();
REVOKE ALL ON FUNCTION jourstory.carousel_requires_cover() FROM PUBLIC,anon,authenticated;
COMMIT;
