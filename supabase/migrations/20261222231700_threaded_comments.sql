BEGIN;
ALTER TABLE jourstory.comments ADD COLUMN parent_id TEXT;
ALTER TABLE jourstory.comments ADD COLUMN reply_depth SMALLINT NOT NULL DEFAULT 0;
ALTER TABLE jourstory.comments ADD CONSTRAINT comments_id_post_unique UNIQUE(id,post);
ALTER TABLE jourstory.comments ADD CONSTRAINT comments_parent_same_post FOREIGN KEY(parent_id,post) REFERENCES jourstory.comments(id,post) ON DELETE CASCADE;
ALTER TABLE jourstory.comments ADD CONSTRAINT comments_reply_depth CHECK((parent_id IS NULL AND reply_depth=0) OR (parent_id IS NOT NULL AND parent_id<>id AND reply_depth BETWEEN 1 AND 3));
CREATE INDEX comments_parent ON jourstory.comments(parent_id,created);
ALTER TABLE jourstory.notices ADD COLUMN comment_id TEXT REFERENCES jourstory.comments(id) ON DELETE CASCADE;
CREATE INDEX notices_comment ON jourstory.notices(comment_id);
CREATE FUNCTION jourstory.comment_thread_visible(viewer text, cid text, post_owner text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 WITH RECURSIVE chain AS (
   SELECT id,parent_id,author,hidden,0 AS d FROM jourstory.comments WHERE id=cid
   UNION ALL
   SELECT c.id,c.parent_id,c.author,c.hidden,chain.d+1
   FROM jourstory.comments c JOIN chain ON c.id=chain.parent_id WHERE chain.d<3
 )
 SELECT EXISTS(SELECT 1 FROM chain WHERE parent_id IS NULL)
 AND NOT EXISTS(SELECT 1 FROM chain c WHERE c.hidden<>0 OR NOT jourstory.comment_visible(viewer,c.author,post_owner))
 AND NOT EXISTS(SELECT 1 FROM chain child JOIN chain ancestor ON ancestor.d>child.d WHERE NOT jourstory.comment_visible(child.author,ancestor.author,post_owner))
$$;
REVOKE ALL ON FUNCTION jourstory.comment_thread_visible(text,text,text) FROM PUBLIC,anon,authenticated;
COMMIT;
