-- Assign tickets to Ticket Assignees; Admin assigns, assignees handle status.
USE AdminUsers;

-- Add assignee column if missing
SET @col_exists := (
  SELECT COUNT(*)
  FROM information_schema.COLUMNS
  WHERE TABLE_SCHEMA = 'AdminUsers'
    AND TABLE_NAME = 'support_requests'
    AND COLUMN_NAME = 'assigneeId'
);

SET @sql := IF(
  @col_exists = 0,
  'ALTER TABLE support_requests ADD COLUMN assigneeId CHAR(36) NULL AFTER userId',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @idx_exists := (
  SELECT COUNT(*)
  FROM information_schema.STATISTICS
  WHERE TABLE_SCHEMA = 'AdminUsers'
    AND TABLE_NAME = 'support_requests'
    AND INDEX_NAME = 'IDX_support_requests_assigneeId'
);

SET @sql := IF(
  @idx_exists = 0,
  'ALTER TABLE support_requests ADD INDEX IDX_support_requests_assigneeId (assigneeId)',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @fk_exists := (
  SELECT COUNT(*)
  FROM information_schema.TABLE_CONSTRAINTS
  WHERE TABLE_SCHEMA = 'AdminUsers'
    AND TABLE_NAME = 'support_requests'
    AND CONSTRAINT_NAME = 'FK_support_requests_assignee'
);

SET @sql := IF(
  @fk_exists = 0,
  'ALTER TABLE support_requests ADD CONSTRAINT FK_support_requests_assignee FOREIGN KEY (assigneeId) REFERENCES users (id) ON DELETE SET NULL ON UPDATE CASCADE',
  'SELECT 1'
);
PREPARE stmt FROM @sql;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

INSERT INTO permissions (name, description)
VALUES (
  'requests.assign',
  'Assign support requests to ticket assignees'
)
ON DUPLICATE KEY UPDATE description = VALUES(description);

INSERT INTO role_permissions (roleId, permissionId)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.name = 'requests.assign'
WHERE r.name = 'ADMIN'
ON DUPLICATE KEY UPDATE roleId = roleId;

-- Admin assigns only; Ticket Assignees update status.
DELETE rp
FROM role_permissions rp
JOIN roles r ON r.id = rp.roleId
JOIN permissions p ON p.id = rp.permissionId
WHERE r.name = 'ADMIN'
  AND p.name = 'requests.approve';
