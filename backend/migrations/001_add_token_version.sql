-- Migration 001: add users.token_version (session invalidation)
--
-- WHO NEEDS THIS: only databases that already existed before this change
-- (e.g. the original XAMPP rentiq_db). Fresh databases get the column
-- automatically from SQLAlchemy (Base.metadata.create_all) at startup.
--
-- SAFE: adds one column with a default. No rows are deleted or changed
-- apart from receiving token_version = 0.
--
-- EFFECT: every login token issued before this change has no token version,
-- so users must log in again once after the upgrade.
--
-- HOW TO RUN (back up first):
--   mysqldump -u <user> -p rentiq_db > rentiq_db_backup.sql
--   mysql -u <user> -p rentiq_db < migrations/001_add_token_version.sql

ALTER TABLE users
    ADD COLUMN token_version INT NOT NULL DEFAULT 0;

-- Verify (should print the new column):
SHOW COLUMNS FROM users LIKE 'token_version';
