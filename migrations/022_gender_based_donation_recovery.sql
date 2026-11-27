-- Safe to run against the selected LifeDrop schema; existing donation records
-- and rewards are preserved while their next review dates are corrected.
SET @lifedrop_schema = DATABASE();

SET @lifedrop_ddl = IF(
  EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = @lifedrop_schema
      AND TABLE_NAME = 'donor_donation_history'
      AND COLUMN_NAME = 'eligibility_interval_days'
  ),
  'SELECT 1',
  'ALTER TABLE donor_donation_history ADD COLUMN eligibility_interval_days SMALLINT UNSIGNED NULL AFTER eligibility_interval_months'
);
PREPARE lifedrop_stmt FROM @lifedrop_ddl;
EXECUTE lifedrop_stmt;
DEALLOCATE PREPARE lifedrop_stmt;

UPDATE donor_donation_history dh
JOIN donors d ON d.user_id = dh.donor_user_id
SET dh.eligibility_interval_days = CASE
      WHEN d.gender = 'Male' THEN 90
      WHEN d.gender = 'Female' THEN 120
      ELSE NULL
    END,
    dh.next_eligible_date = CASE
      WHEN d.gender = 'Male' THEN DATE_ADD(dh.donation_date, INTERVAL 90 DAY)
      WHEN d.gender = 'Female' THEN DATE_ADD(dh.donation_date, INTERVAL 120 DAY)
      ELSE dh.next_eligible_date
    END
WHERE dh.verification_status = 'verified'
  AND dh.eligibility_interval_days IS NULL
  AND d.gender IN ('Male', 'Female');
