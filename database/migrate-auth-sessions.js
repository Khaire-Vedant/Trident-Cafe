require('dotenv').config();
const db = require('../backend/config/db');

(async () => {
  try {
    await db.query(`
      CREATE TABLE IF NOT EXISTS auth_sessions (
        id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
        user_id INT UNSIGNED NOT NULL,
        token_hash CHAR(64) NOT NULL UNIQUE,
        expires_at DATETIME NOT NULL,
        revoked_at DATETIME NULL,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        INDEX idx_auth_sessions_user (user_id),
        INDEX idx_auth_sessions_expiry (expires_at),
        FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
      )
    `);
    await db.query('DELETE FROM auth_sessions WHERE expires_at <= NOW() OR revoked_at IS NOT NULL');
    console.log('Auth session table is ready.');
  } catch (err) {
    console.error('Auth session migration failed:', err);
    process.exitCode = 1;
  } finally {
    await db.end();
  }
})();
