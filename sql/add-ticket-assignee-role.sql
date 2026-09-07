-- Add TICKET_ASSIGNEE role for ticket handling staff.
-- Run against AdminUsers database.

ALTER TABLE users
  MODIFY COLUMN role ENUM('ADMIN', 'USER', 'TICKET_ASSIGNEE')
  NOT NULL DEFAULT 'USER';

INSERT INTO roles (name, description)
VALUES (
  'TICKET_ASSIGNEE',
  'Can view and update support request statuses'
)
ON DUPLICATE KEY UPDATE description = VALUES(description);

INSERT INTO role_permissions (roleId, permissionId)
SELECT r.id, p.id
FROM roles r
JOIN permissions p ON p.name IN (
  'dashboard.view',
  'requests.view_all',
  'requests.approve'
)
WHERE r.name = 'TICKET_ASSIGNEE'
ON DUPLICATE KEY UPDATE roleId = roleId;
