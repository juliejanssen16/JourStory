BEGIN;
CREATE TABLE jourstory.profile_shelves (
 owner text NOT NULL REFERENCES jourstory.profiles(id) ON DELETE CASCADE,
 category text NOT NULL CHECK(category IN ('songs','games','books','quotes','interests')),
 position smallint NOT NULL CHECK(position BETWEEN 1 AND 5),
 title text NOT NULL CHECK(char_length(title) BETWEEN 1 AND 120 AND title=btrim(title)),
 detail text NOT NULL DEFAULT '' CHECK(char_length(detail)<=80 AND detail=btrim(detail)),
 PRIMARY KEY (owner,category,position)
);
ALTER TABLE jourstory.profile_shelves ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON jourstory.profile_shelves FROM PUBLIC,anon,authenticated;
-- Snapshot only shelves a reporter was actually entitled to view. Expired safety
-- evidence is inaccessible, and maintenance removes it after 30 days.
CREATE TABLE jourstory.profile_shelf_report_evidence (
 report text PRIMARY KEY REFERENCES jourstory.reports(id) ON DELETE CASCADE,
 content text NOT NULL CHECK(char_length(content)<=6000),
 expires bigint NOT NULL
);
ALTER TABLE jourstory.profile_shelf_report_evidence ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON jourstory.profile_shelf_report_evidence FROM PUBLIC,anon,authenticated;
COMMIT;
