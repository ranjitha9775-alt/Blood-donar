USE defaultdb;

ALTER TABLE donation_rewards
  DROP CHECK chk_donation_reward_points,
  ADD CONSTRAINT chk_donation_reward_points CHECK (
    (reward_type = 'verified_donation' AND points >= 100
      AND MOD(points, 100) = 0 AND donation_id IS NOT NULL
      AND blood_request_id IS NULL AND camp_registration_id IS NULL)
    OR
    (reward_type = 'emergency_bonus' AND points = 50
      AND donation_id IS NOT NULL AND blood_request_id IS NOT NULL
      AND camp_registration_id IS NULL)
    OR
    (reward_type = 'camp_participation' AND points = 30
      AND camp_registration_id IS NOT NULL AND blood_request_id IS NULL)
  );

UPDATE donation_rewards reward
JOIN (
  SELECT donation_id,
         ROW_NUMBER() OVER (
           PARTITION BY donor_user_id
           ORDER BY donation_date, donation_id
         ) AS donation_ordinal
  FROM donor_donation_history
  WHERE verification_status = 'verified'
) ordered_donations ON ordered_donations.donation_id = reward.donation_id
SET reward.points = ordered_donations.donation_ordinal * 100
WHERE reward.reward_type = 'verified_donation';
