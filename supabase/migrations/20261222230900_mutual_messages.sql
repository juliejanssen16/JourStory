BEGIN;
CREATE TABLE jourstory.dm_control (
 slot BIGINT PRIMARY KEY CHECK(slot=1), enabled BOOLEAN NOT NULL DEFAULT false,
 reviewed_at BIGINT
);
INSERT INTO jourstory.dm_control(slot) VALUES(1);
ALTER TABLE jourstory.profiles ADD COLUMN dm_enabled BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE jourstory.direct_messages (
 id TEXT PRIMARY KEY, author TEXT NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 recipient TEXT NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 body TEXT NOT NULL CHECK(length(body) BETWEEN 1 AND 1000),
 created BIGINT NOT NULL, expires BIGINT NOT NULL, seen BOOLEAN NOT NULL DEFAULT false,
 hidden BIGINT NOT NULL DEFAULT 0, CHECK(author<>recipient)
);
CREATE INDEX dm_author_recipient ON jourstory.direct_messages(author,recipient,created);
CREATE INDEX dm_recipient_seen ON jourstory.direct_messages(recipient,seen,created);
CREATE INDEX dm_expiry ON jourstory.direct_messages(expires);
CREATE TABLE jourstory.dm_report_evidence (
 report TEXT PRIMARY KEY REFERENCES jourstory.reports(id) ON DELETE CASCADE,
 author TEXT NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 recipient TEXT NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 body TEXT NOT NULL, expires BIGINT NOT NULL
);
ALTER TABLE jourstory.dm_control ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.direct_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE jourstory.dm_report_evidence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE jourstory.dm_control,jourstory.direct_messages,jourstory.dm_report_evidence FROM PUBLIC,anon,authenticated;
COMMIT;
