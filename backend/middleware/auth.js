const crypto = require('crypto');
const db = require('../config/db');

function hashToken(token) {
  return crypto.createHash('sha256').update(token).digest('hex');
}

async function getTokenUser(req) {
  const header = req.get('authorization') || '';
  if (!header.startsWith('Bearer ')) return null;
  const token = header.slice(7).trim();
  if (!token) return null;

  const [rows] = await db.query(
    `SELECT u.id, u.username, u.name, u.role, u.status
       FROM auth_sessions s
       JOIN users u ON u.id = s.user_id
      WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > NOW()
      LIMIT 1`,
    [hashToken(token)]
  );
  if (!rows.length || rows[0].status !== 'active') return null;
  const { id, username, name, role } = rows[0];
  return { id, username, name, role };
}

async function authenticate(req) {
  // Token authentication takes precedence over the shared legacy cookie.
  const tokenUser = await getTokenUser(req);
  if (tokenUser) {
    return tokenUser;
  }
  return req.session?.user || null;
}

async function requireAuth(req, res, next) {
  try {
    const user = await authenticate(req);
    if (!user) return res.status(401).json({ error: 'Authentication required' });
    req.user = user;
    next();
  } catch (error) {
    console.error('Authentication error:', error);
    res.status(500).json({ error: 'Unable to authenticate request' });
  }
}

function requireRole(...roles) {
  return async (req, res, next) => {
    try {
      const user = await authenticate(req);
      if (!user) return res.status(401).json({ error: 'Authentication required' });
      req.user = user;
      if (!roles.includes(user.role)) return res.status(403).json({ error: 'Insufficient permissions' });
      next();
    } catch (error) {
      console.error('Role authentication error:', error);
      res.status(500).json({ error: 'Unable to authenticate request' });
    }
  };
}

module.exports = { requireAuth, requireRole, authenticate };
