BEGIN;
ALTER TABLE jourstory.reel_reposts ADD COLUMN note text NOT NULL DEFAULT '' CHECK(char_length(note)<=250);
CREATE TABLE jourstory.content_mentions (
 id text PRIMARY KEY, actor text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 target text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE, handle text NOT NULL,
 kind text NOT NULL CHECK(kind IN ('post','comment','repost','group')),
 post text REFERENCES jourstory.posts(id) ON DELETE CASCADE,
 comment_id text REFERENCES jourstory.comments(id) ON DELETE CASCADE,
 group_message text REFERENCES jourstory.chat_group_messages(id) ON DELETE CASCADE,
 repost_actor text,
 ref text NOT NULL, active boolean NOT NULL DEFAULT true,created bigint NOT NULL,
 CHECK(actor<>target), UNIQUE(kind,ref,actor,target),
 FOREIGN KEY(post,repost_actor) REFERENCES jourstory.reel_reposts(post,actor) ON DELETE CASCADE,
 CHECK((kind='post' AND post=ref AND comment_id IS NULL AND group_message IS NULL AND repost_actor IS NULL) OR
       (kind='comment' AND post IS NOT NULL AND comment_id=ref AND group_message IS NULL AND repost_actor IS NULL) OR
       (kind='repost' AND post=ref AND repost_actor=actor AND comment_id IS NULL AND group_message IS NULL) OR
       (kind='group' AND group_message=ref AND post IS NULL AND comment_id IS NULL AND repost_actor IS NULL))
);
CREATE INDEX content_mentions_ref ON jourstory.content_mentions(kind,ref);
CREATE INDEX content_mentions_target ON jourstory.content_mentions(target,created);
ALTER TABLE jourstory.content_mentions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE jourstory.content_mentions FROM PUBLIC,anon,authenticated;
ALTER TABLE jourstory.notices ADD COLUMN mention_id text REFERENCES jourstory.content_mentions(id) ON DELETE CASCADE;
CREATE UNIQUE INDEX mention_notice_unique ON jourstory.notices(mention_id) WHERE mention_id IS NOT NULL;
CREATE FUNCTION jourstory.mention_source_visible(v text,k text,pid text,cid text,mid text,a text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT jourstory.member_visible(v,a) AND CASE k
 WHEN 'post' THEN jourstory.post_visible(v,pid)
 WHEN 'comment' THEN EXISTS(SELECT 1 FROM jourstory.posts p WHERE p.id=pid AND jourstory.post_visible(v,pid) AND jourstory.comment_thread_visible(v,cid,p.author))
 WHEN 'repost' THEN jourstory.reel_repost_visible(v,a,pid)
 WHEN 'group' THEN EXISTS(SELECT 1 FROM jourstory.chat_group_messages m JOIN jourstory.chat_groups g ON g.id=m.group_id JOIN jourstory.chat_group_members u ON u.group_id=g.id
 WHERE m.id=mid AND m.author=a AND m.hidden=0 AND m.expires>(extract(epoch from statement_timestamp())*1000)::bigint AND u.profile_id=v AND u.accepted_at IS NOT NULL AND g.opened IS NOT NULL AND g.closed_at IS NULL AND jourstory.group_roster_eligible(g.id)
 AND EXISTS(SELECT 1 FROM jourstory.dm_control d CROSS JOIN jourstory.signup_control c WHERE d.slot=1 AND c.slot=1 AND d.enabled AND d.reviewed_at IS NOT NULL AND c.mode='invite' AND NOT c.instant_operated AND NOT c.community_paused))
 ELSE false END;
$$;
CREATE FUNCTION jourstory.mention_visible(v text,mid text) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM jourstory.content_mentions m JOIN jourstory.profiles p ON p.id=m.target
 WHERE m.id=mid AND m.active AND p.age_confirmed=1 AND p.accepted_version=(SELECT policy_version FROM jourstory.signup_control WHERE slot=1)
 AND jourstory.member_visible(v,m.target) AND jourstory.mention_source_visible(v,m.kind,m.post,m.comment_id,m.group_message,m.actor)
 AND jourstory.mention_source_visible(m.target,m.kind,m.post,m.comment_id,m.group_message,m.actor));
$$;
REVOKE ALL ON FUNCTION jourstory.mention_source_visible(text,text,text,text,text,text),jourstory.mention_visible(text,text) FROM PUBLIC,anon,authenticated;
COMMIT;
