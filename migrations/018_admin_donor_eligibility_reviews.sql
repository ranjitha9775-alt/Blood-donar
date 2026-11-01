USE blood_donar_portal;

ALTER TABLE donor_eligibility_reviews
  MODIFY COLUMN reviewed_by_user_id INT NULL,
  ADD COLUMN reviewed_by_admin_id TINYINT UNSIGNED NULL AFTER reviewed_by_user_id,
  ADD KEY idx_eligibility_review_admin (reviewed_by_admin_id),
  ADD CONSTRAINT fk_eligibility_review_admin
    FOREIGN KEY (reviewed_by_admin_id)
    REFERENCES admin_users (admin_id) ON DELETE RESTRICT;
