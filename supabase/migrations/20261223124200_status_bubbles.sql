BEGIN;
CREATE TABLE jourstory.profile_statuses (
 profile_id TEXT PRIMARY KEY REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 id TEXT NOT NULL UNIQUE,
 body TEXT NOT NULL DEFAULT '',
 emoji TEXT NOT NULL DEFAULT '',
 created BIGINT NOT NULL,
 expires BIGINT,
 hidden BIGINT NOT NULL DEFAULT 0,
 CHECK (char_length(body)<=80),
 CHECK (emoji IN ('','♡','💗','💕','✨','🌷','🌸','🌻','☀️','🌙','⭐','☁️','🌈','☕','🎧','📚','🎮','🎨','🐻','🐱','😊','🫶')),
 CHECK (body<>'' OR emoji<>''),
 CHECK (expires IS NULL OR expires>created),
 CHECK (hidden IN (0,1))
);
CREATE INDEX profile_status_expiry ON jourstory.profile_statuses(expires);
CREATE TABLE jourstory.status_report_evidence (
 report TEXT PRIMARY KEY REFERENCES jourstory.reports(id) ON DELETE CASCADE,
 author TEXT NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 reporter TEXT NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 body TEXT NOT NULL,
 emoji TEXT NOT NULL,
 expires BIGINT NOT NULL
);
CREATE INDEX status_report_expiry ON jourstory.status_report_evidence(expires);
ALTER TABLE jourstory.profile_statuses ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.status_report_evidence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE jourstory.profile_statuses,jourstory.status_report_evidence FROM PUBLIC,anon,authenticated;
COMMIT;
