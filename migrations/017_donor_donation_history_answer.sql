USE blood_donar_portal;

ALTER TABLE donors
  ADD COLUMN has_donated_before TINYINT(1) NULL AFTER last_donation_date;

UPDATE donors
SET has_donated_before = 1
WHERE has_donated_before IS NULL
  AND last_donation_date IS NOT NULL;
