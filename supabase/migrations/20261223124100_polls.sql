BEGIN;
CREATE TABLE jourstory.polls (
 id text PRIMARY KEY, post text UNIQUE REFERENCES jourstory.posts(id) ON DELETE CASCADE,
 story text UNIQUE REFERENCES jourstory.stories(id) ON DELETE CASCADE,
 owner text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 question text NOT NULL CHECK(char_length(question) BETWEEN 1 AND 160),
 visibility text NOT NULL CHECK(visibility IN ('private','visible')),
 created bigint NOT NULL, closes bigint NOT NULL,purge_at bigint NOT NULL,
 has_voted boolean NOT NULL DEFAULT false,
 CHECK((post IS NULL)<>(story IS NULL)), CHECK(id=coalesce(post,story)),
 CHECK(closes>created AND purge_at>=closes AND purge_at<=closes+2592000000)
);
CREATE TABLE jourstory.poll_options(poll text NOT NULL REFERENCES jourstory.polls(id) ON DELETE CASCADE,position integer NOT NULL CHECK(position BETWEEN 1 AND 5),label text NOT NULL CHECK(char_length(label) BETWEEN 1 AND 90),PRIMARY KEY(poll,position));
CREATE TABLE jourstory.poll_votes(poll text NOT NULL,voter text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,position integer NOT NULL,voted_at bigint NOT NULL,PRIMARY KEY(poll,voter),FOREIGN KEY(poll,position) REFERENCES jourstory.poll_options(poll,position) ON DELETE CASCADE);
CREATE INDEX polls_owner ON jourstory.polls(owner);
CREATE INDEX polls_purge ON jourstory.polls(purge_at);
CREATE INDEX poll_votes_voter ON jourstory.poll_votes(voter);
CREATE TABLE jourstory.poll_report_evidence(report text PRIMARY KEY REFERENCES jourstory.reports(id) ON DELETE CASCADE,content text NOT NULL,expires bigint NOT NULL);
ALTER TABLE jourstory.polls ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.poll_options ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.poll_votes ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.poll_report_evidence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON jourstory.polls,jourstory.poll_options,jourstory.poll_votes,jourstory.poll_report_evidence FROM PUBLIC,anon,authenticated;
CREATE FUNCTION jourstory.poll_visible(viewer text,pid text) RETURNS boolean LANGUAGE sql STABLE SET search_path=pg_catalog AS $$
 SELECT EXISTS(SELECT 1 FROM jourstory.polls p JOIN jourstory.profiles v ON v.id=viewer JOIN jourstory.profiles a ON a.id=p.owner JOIN jourstory.signup_control g ON g.slot=1
 WHERE p.id=pid AND g.mode<>'public' AND NOT g.instant_operated AND NOT g.community_paused
 AND v.age_confirmed=1 AND a.age_confirmed=1 AND v.accepted_version=g.policy_version AND a.accepted_version=g.policy_version
 AND jourstory.member_visible(viewer,p.owner) AND jourstory.member_visible(p.owner,viewer)
 AND ((p.post IS NOT NULL AND jourstory.post_visible(viewer,p.post)) OR (p.story IS NOT NULL AND jourstory.story_visible(viewer,p.story))))
$$;
CREATE FUNCTION jourstory.erase_poll_votes_on_revocation() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
DECLARE a text; b text;
BEGIN
 IF TG_OP='DELETE' THEN a:=OLD.actor; b:=OLD.target; ELSE a:=NEW.actor; b:=NEW.target; END IF;
 DELETE FROM jourstory.poll_votes v USING jourstory.polls p WHERE v.poll=p.id
 AND ((v.voter=a AND p.owner=b) OR (v.voter=b AND p.owner=a));
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END;
$$;
CREATE TRIGGER erase_poll_votes_unfollow AFTER DELETE ON jourstory.following FOR EACH ROW EXECUTE FUNCTION jourstory.erase_poll_votes_on_revocation();
CREATE TRIGGER erase_poll_votes_block AFTER INSERT ON jourstory.blocks FOR EACH ROW EXECUTE FUNCTION jourstory.erase_poll_votes_on_revocation();
REVOKE ALL ON FUNCTION jourstory.poll_visible(text,text),jourstory.erase_poll_votes_on_revocation() FROM PUBLIC,anon,authenticated;
COMMIT;
