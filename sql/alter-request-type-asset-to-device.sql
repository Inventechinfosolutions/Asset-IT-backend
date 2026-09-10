-- Rename support_requests.requestType enum value ASSET → DEVICE.
-- Run against AdminUsers database.

-- 1. Add DEVICE to the enum (keep ASSET temporarily so existing rows remain valid)
ALTER TABLE support_requests
  MODIFY COLUMN requestType ENUM('ASSET', 'DEVICE', 'IT_SUPPORT') NOT NULL;

-- 2. Migrate existing ASSET rows to DEVICE
-- Uses primary key so this works with MySQL Workbench safe update mode
UPDATE support_requests
SET requestType = 'DEVICE'
WHERE id > 0
  AND requestType = 'ASSET';

-- 3. Remove ASSET from the enum (final: DEVICE, IT_SUPPORT)
ALTER TABLE support_requests
  MODIFY COLUMN requestType ENUM('DEVICE', 'IT_SUPPORT') NOT NULL;
