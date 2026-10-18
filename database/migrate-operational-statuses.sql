-- Run once against the existing trident_cafe database before using the new status controls.
USE trident_cafe;
ALTER TABLE cafe_tables MODIFY status ENUM('available','occupied','unavailable','reserved','cleaning') NOT NULL DEFAULT 'available';
ALTER TABLE users MODIFY status ENUM('active','on_leave','inactive') NOT NULL DEFAULT 'active';
