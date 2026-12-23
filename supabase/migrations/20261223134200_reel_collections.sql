BEGIN;
CREATE TABLE jourstory.reel_collections (
 id text PRIMARY KEY, owner text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 name text NOT NULL CHECK(char_length(btrim(name)) BETWEEN 1 AND 40),
 created bigint NOT NULL, updated bigint NOT NULL, UNIQUE(id,owner)
);
CREATE UNIQUE INDEX reel_collections_owner_name ON jourstory.reel_collections(owner,lower(name));
CREATE TABLE jourstory.reel_collection_items (
 collection text NOT NULL, owner text NOT NULL,
 post text NOT NULL REFERENCES jourstory.reels(post) ON DELETE CASCADE,
 created bigint NOT NULL, PRIMARY KEY(collection,post),
 FOREIGN KEY(collection,owner) REFERENCES jourstory.reel_collections(id,owner) ON DELETE CASCADE
);
CREATE INDEX reel_collection_items_owner_post ON jourstory.reel_collection_items(owner,post);
ALTER TABLE jourstory.reel_collections ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.reel_collection_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON jourstory.reel_collections,jourstory.reel_collection_items FROM PUBLIC,anon,authenticated;

-- A private collection never grants access. Removing a follow or blocking
-- permanently erases the affected references, rather than resurrecting them
-- after a subsequent follow or unblock. Existing unrelated collections remain.
CREATE FUNCTION jourstory.erase_reel_collection_connection() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE a text; b text;
BEGIN
 IF TG_OP='DELETE' THEN a:=OLD.actor; b:=OLD.target; ELSE a:=NEW.actor; b:=NEW.target; END IF;
 DELETE FROM jourstory.reel_collection_items i USING jourstory.posts p
 WHERE i.post=p.id AND ((i.owner=a AND p.author=b) OR
 (TG_OP='INSERT' AND i.owner=b AND p.author=a));
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END;$$;
CREATE TRIGGER reel_collections_unfollow AFTER DELETE ON jourstory.following FOR EACH ROW EXECUTE FUNCTION jourstory.erase_reel_collection_connection();
CREATE TRIGGER reel_collections_block AFTER INSERT ON jourstory.blocks FOR EACH ROW EXECUTE FUNCTION jourstory.erase_reel_collection_connection();

-- Removed/hidden clips may not leave references in collections. Deletion of
-- originals, clips, collections and owners also cascades via foreign keys.
CREATE FUNCTION jourstory.erase_hidden_reel_collection_items() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.hidden<>0 AND OLD.hidden IS DISTINCT FROM NEW.hidden THEN
  DELETE FROM jourstory.reel_collection_items WHERE post=NEW.id;
 END IF;
 RETURN NEW;
END;$$;
CREATE TRIGGER reel_collection_hide AFTER UPDATE OF hidden ON jourstory.posts FOR EACH ROW EXECUTE FUNCTION jourstory.erase_hidden_reel_collection_items();
REVOKE ALL ON FUNCTION jourstory.erase_reel_collection_connection(),jourstory.erase_hidden_reel_collection_items() FROM PUBLIC,anon,authenticated;
COMMIT;
