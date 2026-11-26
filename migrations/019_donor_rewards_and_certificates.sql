USE blood_donar_portal;

CREATE TABLE IF NOT EXISTS donation_rewards (
  reward_id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
  donor_user_id INT NOT NULL,
  donation_id BIGINT UNSIGNED NULL,
  blood_request_id INT NULL,
  camp_registration_id BIGINT UNSIGNED NULL,
  reward_type ENUM('verified_donation', 'emergency_bonus', 'camp_participation') NOT NULL,
  points INT UNSIGNED NOT NULL,
  description VARCHAR(255) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (reward_id),
  UNIQUE KEY uq_donation_reward_source (donation_id, reward_type),
  UNIQUE KEY uq_camp_reward_source (camp_registration_id, reward_type),
  KEY idx_donation_rewards_donor (donor_user_id, created_at),
  CONSTRAINT chk_donation_reward_points CHECK (
    (reward_type = 'verified_donation' AND points = 100
      AND donation_id IS NOT NULL AND blood_request_id IS NULL
      AND camp_registration_id IS NULL)
    OR
    (reward_type = 'emergency_bonus' AND points = 50
      AND donation_id IS NOT NULL AND blood_request_id IS NOT NULL
      AND camp_registration_id IS NULL)
    OR
    (reward_type = 'camp_participation' AND points = 30
      AND camp_registration_id IS NOT NULL AND blood_request_id IS NULL)
  ),
  CONSTRAINT fk_donation_reward_donor FOREIGN KEY (donor_user_id)
    REFERENCES users (user_id) ON DELETE RESTRICT,
  CONSTRAINT fk_donation_reward_donation FOREIGN KEY (donation_id)
    REFERENCES donor_donation_history (donation_id) ON DELETE RESTRICT,
  CONSTRAINT fk_donation_reward_request FOREIGN KEY (blood_request_id)
    REFERENCES blood_requests (request_id) ON DELETE RESTRICT,
  CONSTRAINT fk_donation_reward_camp_registration FOREIGN KEY (camp_registration_id)
    REFERENCES camp_registrations (registration_id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

CREATE TABLE IF NOT EXISTS certificates (
  certificate_id CHAR(35) NOT NULL,
  donation_id BIGINT UNSIGNED NOT NULL,
  donor_user_id INT NOT NULL,
  donor_name VARCHAR(100) NOT NULL,
  donation_date DATE NOT NULL,
  issued_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  issuer VARCHAR(50) NOT NULL DEFAULT 'LifeDrop',
  PRIMARY KEY (certificate_id),
  UNIQUE KEY uq_certificate_donation (donation_id),
  KEY idx_certificate_donor (donor_user_id, issued_at),
  CONSTRAINT fk_certificate_donation FOREIGN KEY (donation_id)
    REFERENCES donor_donation_history (donation_id) ON DELETE RESTRICT,
  CONSTRAINT fk_certificate_donor FOREIGN KEY (donor_user_id)
    REFERENCES users (user_id) ON DELETE RESTRICT
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4;

SET @donation_date_index_sql = IF(
  EXISTS (
    SELECT 1 FROM INFORMATION_SCHEMA.STATISTICS
    WHERE TABLE_SCHEMA = DATABASE()
      AND TABLE_NAME = 'donor_donation_history'
      AND INDEX_NAME = 'uq_donation_history_donor_date'
  ),
  'SELECT 1',
  'CREATE UNIQUE INDEX uq_donation_history_donor_date ON donor_donation_history (donor_user_id, donation_date)'
);
PREPARE donation_date_index_statement FROM @donation_date_index_sql;
EXECUTE donation_date_index_statement;
DEALLOCATE PREPARE donation_date_index_statement;

INSERT IGNORE INTO donation_rewards
  (donor_user_id, donation_id, reward_type, points, description, created_at)
SELECT donor_user_id, donation_id, 'verified_donation', 100,
       'Verified blood donation', UTC_TIMESTAMP()
FROM donor_donation_history
WHERE verification_status = 'verified';

INSERT IGNORE INTO certificates
  (certificate_id, donation_id, donor_user_id, donor_name, donation_date, issued_at, issuer)
SELECT CONCAT('LD-', UPPER(REPLACE(UUID(), '-', ''))),
       dh.donation_id, dh.donor_user_id, u.full_name, dh.donation_date,
       dh.verified_at, 'LifeDrop'
FROM donor_donation_history dh
JOIN users u ON u.user_id = dh.donor_user_id AND u.role = 'donor'
WHERE dh.verification_status = 'verified';
