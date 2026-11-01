USE blood_donar_portal;

ALTER TABLE donors
  ADD COLUMN donation_status VARCHAR(24) NOT NULL DEFAULT 'none' AFTER next_eligible_date,
  ADD COLUMN eligibility_status VARCHAR(32) NOT NULL DEFAULT 'available_for_review'
    AFTER donation_status;
