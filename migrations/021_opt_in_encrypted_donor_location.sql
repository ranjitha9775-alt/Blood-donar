-- Run against the selected LifeDrop schema, or allow server.js to apply the
-- same additive migration during database initialization.
SET @lifedrop_schema = DATABASE();

SET @lifedrop_ddl = IF(
  EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = @lifedrop_schema
      AND TABLE_NAME = 'donors'
      AND COLUMN_NAME = 'location_coordinates_encrypted'
  ),
  'SELECT 1',
  'ALTER TABLE donors ADD COLUMN location_coordinates_encrypted TEXT NULL'
);
PREPARE lifedrop_stmt FROM @lifedrop_ddl;
EXECUTE lifedrop_stmt;
DEALLOCATE PREPARE lifedrop_stmt;

SET @lifedrop_ddl = IF(
  EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = @lifedrop_schema
      AND TABLE_NAME = 'donors'
      AND COLUMN_NAME = 'location_consent_at'
  ),
  'SELECT 1',
  'ALTER TABLE donors ADD COLUMN location_consent_at DATETIME NULL'
);
PREPARE lifedrop_stmt FROM @lifedrop_ddl;
EXECUTE lifedrop_stmt;
DEALLOCATE PREPARE lifedrop_stmt;

SET @lifedrop_ddl = IF(
  EXISTS (
    SELECT 1 FROM information_schema.COLUMNS
    WHERE TABLE_SCHEMA = @lifedrop_schema
      AND TABLE_NAME = 'donors'
      AND COLUMN_NAME = 'location_coordinates_updated_at'
  ),
  'SELECT 1',
  'ALTER TABLE donors ADD COLUMN location_coordinates_updated_at DATETIME NULL'
);
PREPARE lifedrop_stmt FROM @lifedrop_ddl;
EXECUTE lifedrop_stmt;
DEALLOCATE PREPARE lifedrop_stmt;

SET @lifedrop_ddl = IF(
  EXISTS (
    SELECT 1 FROM information_schema.STATISTICS
    WHERE TABLE_SCHEMA = @lifedrop_schema
      AND TABLE_NAME = 'donors'
      AND INDEX_NAME = 'idx_donor_location_consent'
  ),
  'SELECT 1',
  'CREATE INDEX idx_donor_location_consent ON donors (location_consent_at, location_coordinates_updated_at)'
);
PREPARE lifedrop_stmt FROM @lifedrop_ddl;
EXECUTE lifedrop_stmt;
DEALLOCATE PREPARE lifedrop_stmt;
