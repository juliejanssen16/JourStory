BEGIN;
ALTER TABLE jourstory.protected_age_proofs ADD COLUMN renewal_notified_expiry timestamptz;
ALTER TABLE jourstory.push_devices DROP CONSTRAINT push_devices_categories_check;
ALTER TABLE jourstory.push_devices ADD CONSTRAINT push_devices_categories_check CHECK(categories <@ ARRAY['messages','comments','reactions','connections','edits','subscriptions','renewals']::text[] AND cardinality(categories) BETWEEN 1 AND 7);
ALTER TABLE jourstory.push_events DROP CONSTRAINT push_events_category_check;
ALTER TABLE jourstory.push_events ADD CONSTRAINT push_events_category_check CHECK(category IN ('messages','comments','reactions','connections','edits','subscriptions','renewals'));
ALTER TABLE jourstory.push_events DROP CONSTRAINT push_events_source_check;
ALTER TABLE jourstory.push_events ADD CONSTRAINT push_events_source_check CHECK(source IN ('notice','message','follow','dm-reaction','test','group-message','group-reaction','teen-renewal'));
COMMIT;
