USE blood_donar_portal;

CREATE TABLE IF NOT EXISTS blood_bank_staff_access_requests (
  request_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  user_id BIGINT UNSIGNED NOT NULL,
  requested_bank_name VARCHAR(150) NOT NULL,
  position_title VARCHAR(100) NOT NULL,
  request_reason VARCHAR(500) NOT NULL,
  request_status ENUM('pending', 'approved', 'rejected') NOT NULL DEFAULT 'pending',
  requested_at DATETIME NOT NULL,
  reviewed_by_admin_id TINYINT UNSIGNED NULL,
  reviewed_at DATETIME NULL,
  assigned_bank_id INT NULL,
  review_notes VARCHAR(500) NULL,
  PRIMARY KEY (request_id),
  KEY idx_staff_access_request_status (request_status, requested_at),
  KEY idx_staff_access_request_user (user_id, request_status, requested_at),
  CONSTRAINT fk_staff_access_request_user FOREIGN KEY (user_id)
    REFERENCES users (user_id) ON DELETE CASCADE,
  CONSTRAINT fk_staff_access_request_admin FOREIGN KEY (reviewed_by_admin_id)
    REFERENCES admin_users (admin_id) ON DELETE RESTRICT,
  CONSTRAINT fk_staff_access_request_bank FOREIGN KEY (assigned_bank_id)
    REFERENCES blood_banks (blood_bank_id) ON DELETE SET NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;
