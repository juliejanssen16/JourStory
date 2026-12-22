BEGIN;
UPDATE jourstory.signup_control SET max_accounts=25 WHERE slot=1 AND mode='closed' AND max_accounts=100;
COMMIT;
