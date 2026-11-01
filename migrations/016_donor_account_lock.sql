USE blood_donar_portal;

ALTER TABLE donors
  ADD COLUMN account_status VARCHAR(24) NOT NULL DEFAULT 'ACTIVE',
  ADD COLUMN eligible_for_review_at DATE NULL;
