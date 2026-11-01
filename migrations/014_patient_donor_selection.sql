USE blood_donar_portal;

ALTER TABLE blood_requests
  MODIFY COLUMN status VARCHAR(32) NOT NULL DEFAULT 'Pending Verification';
