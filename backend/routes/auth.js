const router = require('express').Router();
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const db = require('../config/db');

const TOKEN_TTL_MS = 8 * 60 * 60 * 1000;

function createToken() {
  return crypto.randomBytes(32).toString('hex');
}

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

async function revokeToken(token) {
  if (!token) return;
  await db.query('UPDATE auth_sessions SET revoked_at = NOW() WHERE token_hash = ?', [hashToken(token)]);
}

router.post('/login', async (req, res) => {
  try {
    const { username, password } = req.body || {};
    if (!username || !password) return res.status(400).json({ error: 'Username and password are required' });

    const [rows] = await db.query(
      'SELECT id, username, name, password_hash, role, status FROM users WHERE username = ? LIMIT 1',
      [username.trim()]
    );
    if (!rows.length || rows[0].status !== 'active') return res.status(401).json({ error: 'Invalid credentials' });

    const user = rows[0];
    const valid = await bcrypt.compare(password, user.password_hash);
    if (!valid) return res.status(401).json({ error: 'Invalid credentials' });

    const sessionToken = createToken();
    const expiresAt = new Date(Date.now() + TOKEN_TTL_MS);
    await db.query(
      'INSERT INTO auth_sessions (user_id, token_hash, expires_at) VALUES (?, ?, ?)',
      [user.id, hashToken(sessionToken), expiresAt]
    );

    const safeUser = { id: user.id, username: user.username, name: user.name, role: user.role };
    // Keep the legacy cookie session for compatibility, but the frontend uses
    // the tab-scoped token below. This prevents one browser tab from changing
    // another tab's authenticated role.
    req.session.user = safeUser;

    res.json({ user: safeUser, token: sessionToken, expiresAt });
  } catch (error) {
    console.error('Login error:', error);
    res.status(500).json({ error: 'Unable to process login right now' });
  }
});

router.post('/logout', async (req, res) => {
  try {
    const header = req.get('authorization') || '';
    const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';
    await revokeToken(token);

    // Also destroy the legacy cookie session. Other tabs using their own token
    // remain authenticated because middleware authenticates them independently.
    req.session.destroy(error => {
      if (error) return res.status(500).json({ error: 'Unable to log out' });
      res.clearCookie('connect.sid');
      res.json({ message: 'Logged out' });
    });
  } catch (error) {
    console.error('Logout error:', error);
    res.status(500).json({ error: 'Unable to log out' });
  }
});

router.get('/me', async (req, res) => {
  // The auth middleware is intentionally not required here so /me can report
  // authentication status without changing the route contract.
  const header = req.get('authorization') || '';
  const token = header.startsWith('Bearer ') ? header.slice(7).trim() : '';

  try {
    if (token) {
      const [rows] = await db.query(
        `SELECT u.id, u.username, u.name, u.role, u.status
           FROM auth_sessions s
           JOIN users u ON u.id = s.user_id
          WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > NOW()
          LIMIT 1`,
        [hashToken(token)]
      );
      if (!rows.length || rows[0].status !== 'active') return res.status(401).json({ error: 'Not authenticated' });
      const { id, username, name, role } = rows[0];
      return res.json({ user: { id, username, name, role } });
    }

    if (!req.session.user) return res.status(401).json({ error: 'Not authenticated' });
    return res.json({ user: req.session.user });
  } catch (error) {
    console.error('Auth check error:', error);
    return res.status(500).json({ error: 'Unable to check authentication right now' });
  }
});

module.exports = router;
