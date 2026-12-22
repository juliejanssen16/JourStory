BEGIN;
ALTER TABLE jourstory.profiles ADD COLUMN banner_gif text CHECK(banner_gif IN ('heart','hug','hello','good-morning','good-night','thank-you','proud','you-got-this','yay','laugh','wow','sad','thinking','sleepy','coffee','flowers','rainbow','sparkle','okay','celebrate'));
ALTER TABLE jourstory.posts ADD COLUMN gif_id text CHECK(gif_id IN ('heart','hug','hello','good-morning','good-night','thank-you','proud','you-got-this','yay','laugh','wow','sad','thinking','sleepy','coffee','flowers','rainbow','sparkle','okay','celebrate'));
ALTER TABLE jourstory.comments ADD COLUMN gif_id text CHECK(gif_id IN ('heart','hug','hello','good-morning','good-night','thank-you','proud','you-got-this','yay','laugh','wow','sad','thinking','sleepy','coffee','flowers','rainbow','sparkle','okay','celebrate'));
ALTER TABLE jourstory.direct_messages ADD COLUMN gif_id text CHECK(gif_id IN ('heart','hug','hello','good-morning','good-night','thank-you','proud','you-got-this','yay','laugh','wow','sad','thinking','sleepy','coffee','flowers','rainbow','sparkle','okay','celebrate'));
ALTER TABLE jourstory.dm_report_evidence ADD COLUMN gif_id text CHECK(gif_id IN ('heart','hug','hello','good-morning','good-night','thank-you','proud','you-got-this','yay','laugh','wow','sad','thinking','sleepy','coffee','flowers','rainbow','sparkle','okay','celebrate'));
ALTER TABLE jourstory.direct_messages DROP CONSTRAINT direct_messages_body_check;
ALTER TABLE jourstory.direct_messages ADD CONSTRAINT direct_messages_body_check CHECK(length(body)<=1000 AND (length(body)>0 OR gif_id IS NOT NULL));
COMMIT;
