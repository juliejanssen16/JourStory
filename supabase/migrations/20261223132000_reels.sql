BEGIN;
CREATE TABLE jourstory.reel_control(
 slot int PRIMARY KEY CHECK(slot=1), enabled boolean NOT NULL DEFAULT false, reviewed_at bigint
);
INSERT INTO jourstory.reel_control(slot) VALUES(1);
CREATE TABLE jourstory.reels(
 post text PRIMARY KEY REFERENCES jourstory.posts(id) ON DELETE CASCADE,
 object_key text NOT NULL UNIQUE CHECK(object_key='reels/'||post),
 bytes integer NOT NULL CHECK(bytes>0 AND bytes<=4194304),
 seconds numeric NOT NULL CHECK(seconds>0 AND seconds<=30)
);
CREATE TABLE jourstory.reel_egress(
 month_utc text PRIMARY KEY CHECK(month_utc ~ '^[0-9]{4}-[0-9]{2}$'),
 bytes bigint NOT NULL CHECK(bytes BETWEEN 0 AND 1073741824)
);
ALTER TABLE jourstory.reels ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.reel_control ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.reel_egress ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE jourstory.reels,jourstory.reel_control,jourstory.reel_egress FROM PUBLIC,anon,authenticated;
CREATE FUNCTION jourstory.queue_removed_reel() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 INSERT INTO jourstory.media_cleanup_queue(object_key,queued) VALUES(OLD.object_key,(extract(epoch from clock_timestamp())*1000)::bigint) ON CONFLICT DO NOTHING;
 RETURN NULL;
END;
$$;
CREATE TRIGGER queue_deleted_reel AFTER DELETE ON jourstory.reels FOR EACH ROW EXECUTE FUNCTION jourstory.queue_removed_reel();
CREATE FUNCTION jourstory.reels_ready() RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM jourstory.reel_control r CROSS JOIN jourstory.signup_control g
 WHERE r.slot=1 AND r.enabled AND r.reviewed_at IS NOT NULL AND g.slot=1 AND g.mode='invite' AND NOT g.instant_operated AND NOT g.community_paused
 AND g.controller_reviewed_at IS NOT NULL AND g.controller_review_version=g.policy_version
 AND g.safety_checked_at>(extract(epoch from clock_timestamp())*1000)::bigint-86400000)
$$;
-- Use the same gate for direct post links, feeds, comments, counts, notifications and media.
CREATE OR REPLACE FUNCTION jourstory.post_visible(viewer text,pid text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(
 SELECT 1 FROM jourstory.posts p
 WHERE p.id=pid AND p.hidden=0 AND jourstory.member_visible(viewer,p.author)
 AND (NOT EXISTS(SELECT 1 FROM jourstory.reels r WHERE r.post=p.id)
 OR (jourstory.reels_ready() AND p.audience='followers'
 AND EXISTS(SELECT 1 FROM jourstory.signup_control g JOIN jourstory.profiles v ON v.id=viewer JOIN jourstory.profiles a ON a.id=p.author
 WHERE g.slot=1 AND v.age_confirmed=1 AND a.age_confirmed=1 AND v.accepted_version=g.policy_version AND a.accepted_version=g.policy_version)))
 AND (p.author=viewer
 OR (p.audience='followers' AND jourstory.approved_viewer(viewer,p.author))
 OR (p.audience IN ('global','selected')
 AND EXISTS(SELECT 1 FROM jourstory.signup_control g JOIN jourstory.profiles v ON v.id=viewer JOIN jourstory.profiles a ON a.id=p.author
 WHERE g.slot=1 AND g.mode<>'public' AND NOT g.instant_operated AND NOT g.community_paused
 AND v.age_confirmed=1 AND a.age_confirmed=1 AND v.accepted_version=g.policy_version AND a.accepted_version=g.policy_version)
 AND jourstory.member_visible(p.author,viewer)
 AND (p.audience='global' OR (jourstory.approved_viewer(viewer,p.author) AND EXISTS(SELECT 1 FROM jourstory.post_audience_members m WHERE m.post=p.id AND m.recipient=viewer)))))
 )
$$;
REVOKE ALL ON FUNCTION jourstory.queue_removed_reel(),jourstory.reels_ready(),jourstory.post_visible(text,text) FROM PUBLIC,anon,authenticated;
COMMIT;
