BEGIN;
-- Circles are private audience shortcuts, not shared groups. A share copies its
-- eligible recipient IDs to independent immutable grants. Changing/deleting a
-- circle never grants access to an existing post or story.
CREATE TABLE jourstory.circles (
 id text PRIMARY KEY, owner text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 name text NOT NULL CHECK(char_length(btrim(name)) BETWEEN 1 AND 32),
 created bigint NOT NULL, updated bigint NOT NULL, UNIQUE(id,owner)
);
CREATE UNIQUE INDEX circles_owner_name ON jourstory.circles(owner,lower(name));
CREATE TABLE jourstory.circle_members (
 circle text NOT NULL, owner text NOT NULL, recipient text NOT NULL,
 PRIMARY KEY(circle,recipient),
 FOREIGN KEY(circle,owner) REFERENCES jourstory.circles(id,owner) ON DELETE CASCADE,
 FOREIGN KEY(recipient,owner) REFERENCES jourstory.following(actor,target) ON DELETE CASCADE
);
CREATE INDEX circle_members_follow ON jourstory.circle_members(recipient,owner);
ALTER TABLE jourstory.stories ADD COLUMN audience text NOT NULL DEFAULT 'followers'
 CHECK(audience IN ('followers','selected'));
CREATE TABLE jourstory.story_audience_members (
 story text NOT NULL REFERENCES jourstory.stories(id) ON DELETE CASCADE,
 recipient text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 PRIMARY KEY(story,recipient)
);
CREATE INDEX story_audience_recipient ON jourstory.story_audience_members(recipient,story);
ALTER TABLE jourstory.circles ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.circle_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.story_audience_members ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON jourstory.circles,jourstory.circle_members,jourstory.story_audience_members FROM PUBLIC,anon,authenticated;

-- The single gate for story feed, direct media, reporting and view receipts.
-- Existing stories retain their approved-followers behavior.
CREATE FUNCTION jourstory.story_visible(viewer text,sid text)
RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM jourstory.stories s WHERE s.id=sid AND s.hidden=0
 AND s.expires>(extract(epoch from statement_timestamp())*1000)::bigint
 AND jourstory.approved_viewer(viewer,s.author)
 AND (s.author=viewer OR s.audience='followers' OR (s.audience='selected'
 AND jourstory.member_visible(s.author,viewer)
 AND EXISTS(SELECT 1 FROM jourstory.signup_control g JOIN jourstory.profiles v ON v.id=viewer JOIN jourstory.profiles a ON a.id=s.author
 WHERE g.slot=1 AND g.mode<>'public' AND NOT g.instant_operated AND NOT g.community_paused
 AND v.age_confirmed=1 AND a.age_confirmed=1 AND v.accepted_version=g.policy_version AND a.accepted_version=g.policy_version)
 AND EXISTS(SELECT 1 FROM jourstory.story_audience_members m WHERE m.story=s.id AND m.recipient=viewer))))
$$;
-- Permanently revoke selected-story access when a following relation is removed,
-- including block operations. Circle membership cascades via the following FK.
CREATE FUNCTION jourstory.revoke_selected_story_access() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 DELETE FROM jourstory.story_audience_members m USING jourstory.stories s
 WHERE m.story=s.id AND s.author=OLD.target AND m.recipient=OLD.actor;
 RETURN OLD;
END;
$$;
CREATE TRIGGER revoke_selected_story_access AFTER DELETE ON jourstory.following FOR EACH ROW EXECUTE FUNCTION jourstory.revoke_selected_story_access();
REVOKE ALL ON FUNCTION jourstory.story_visible(text,text),jourstory.revoke_selected_story_access() FROM PUBLIC,anon,authenticated;
COMMIT;
