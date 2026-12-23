BEGIN;
ALTER TABLE jourstory.posts ADD COLUMN revision integer NOT NULL DEFAULT 1 CHECK(revision>=1), ADD COLUMN edited_at bigint;
ALTER TABLE jourstory.comments ADD COLUMN edit_state text NOT NULL DEFAULT 'visible' CHECK(edit_state IN ('visible','pending','withdrawn'));
CREATE TABLE jourstory.post_edit_snapshots (
 post text NOT NULL REFERENCES jourstory.posts(id) ON DELETE CASCADE,
 revision integer NOT NULL, body text NOT NULL, created bigint NOT NULL, expires bigint NOT NULL,
 PRIMARY KEY(post,revision)
);
CREATE TABLE jourstory.post_edit_reviews (
 id text PRIMARY KEY, post text NOT NULL REFERENCES jourstory.posts(id) ON DELETE CASCADE,
 actor text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 kind text NOT NULL CHECK(kind IN ('like','save','comment','reaction')),
 interaction text NOT NULL, comment_id text REFERENCES jourstory.comments(id) ON DELETE CASCADE,
 emoji text, source_revision integer NOT NULL, target_revision integer NOT NULL,
 created bigint NOT NULL, expires bigint NOT NULL,
 UNIQUE(post,actor,kind,interaction),
 FOREIGN KEY(post,source_revision) REFERENCES jourstory.post_edit_snapshots(post,revision) ON DELETE CASCADE,
 CHECK(target_revision>source_revision),
 CHECK((kind IN ('comment','reaction'))=(comment_id IS NOT NULL)),
 CHECK((kind='reaction')=(emoji IS NOT NULL))
);
CREATE INDEX post_edit_reviews_actor ON jourstory.post_edit_reviews(actor,expires);
CREATE INDEX post_edit_reviews_post ON jourstory.post_edit_reviews(post,target_revision);
ALTER TABLE jourstory.post_edit_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.post_edit_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON jourstory.post_edit_snapshots,jourstory.post_edit_reviews FROM PUBLIC,anon,authenticated;
-- Hide any unresolved/withdrawn comment and every descendant, including formerly
-- visible replies and their reactions, regardless of the viewer's role.
CREATE OR REPLACE FUNCTION jourstory.comment_thread_visible(viewer text,cid text,post_owner text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 WITH RECURSIVE chain AS (
   SELECT c.id,c.parent_id,c.author,c.hidden,c.edit_state,c.post,0 AS d FROM jourstory.comments c JOIN jourstory.posts p ON p.id=c.post WHERE c.id=cid AND p.author=post_owner
   UNION ALL
   SELECT c.id,c.parent_id,c.author,c.hidden,c.edit_state,c.post,chain.d+1
   FROM jourstory.comments c JOIN chain ON c.id=chain.parent_id AND c.post=chain.post WHERE chain.d<3
 )
 SELECT EXISTS(SELECT 1 FROM chain WHERE parent_id IS NULL)
 AND NOT EXISTS(SELECT 1 FROM chain c WHERE c.hidden<>0 OR c.edit_state<>'visible' OR NOT jourstory.post_comment_visible(viewer,c.author,c.post))
 AND NOT EXISTS(SELECT 1 FROM chain child JOIN chain ancestor ON ancestor.d>child.d WHERE NOT jourstory.post_comment_visible(child.author,ancestor.author,ancestor.post))
$$;
REVOKE ALL ON FUNCTION jourstory.comment_thread_visible(text,text,text) FROM PUBLIC,anon,authenticated;
-- Separate opt-in push category. Existing devices do not acquire this preference.
ALTER TABLE jourstory.push_devices DROP CONSTRAINT push_devices_categories_check;
ALTER TABLE jourstory.push_devices ADD CONSTRAINT push_devices_categories_check CHECK(categories <@ ARRAY['messages','comments','reactions','connections','edits']::text[] AND cardinality(categories) BETWEEN 1 AND 5);
ALTER TABLE jourstory.push_events DROP CONSTRAINT push_events_category_check;
ALTER TABLE jourstory.push_events ADD CONSTRAINT push_events_category_check CHECK(category IN ('messages','comments','reactions','connections','edits'));
CREATE OR REPLACE FUNCTION jourstory.push_notice_trigger() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF NEW.kind IN ('like','comment-reaction','comment','reply','follow-approved','edit-review') THEN
  PERFORM jourstory.queue_push_event(NEW.target,NEW.actor,CASE WHEN NEW.kind IN ('like','comment-reaction') THEN 'reactions' WHEN NEW.kind='follow-approved' THEN 'connections' WHEN NEW.kind='edit-review' THEN 'edits' ELSE 'comments' END,'notice',NEW.id,NEW.created);
 END IF; RETURN NEW;
END;$$;
REVOKE ALL ON FUNCTION jourstory.push_notice_trigger() FROM PUBLIC,anon,authenticated;
COMMIT;
