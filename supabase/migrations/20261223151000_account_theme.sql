BEGIN;
-- NULL is an unset account preference, preserving an existing device choice
-- until the member explicitly chooses a theme on that device.
ALTER TABLE jourstory.profiles ADD COLUMN app_theme text
 CHECK(app_theme IS NULL OR app_theme IN ('pink','white','dark','lavender','mint','peach','blue'));
COMMIT;
