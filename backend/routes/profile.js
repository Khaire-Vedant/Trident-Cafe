const router = require('express').Router();
const bcrypt = require('bcryptjs');
const db = require('../config/db');
const { requireAuth } = require('../middleware/auth');

// Profile APIs always use req.user, which is populated from the tab-specific
// bearer token by authenticate(). Do not use req.session.user here because
// the legacy cookie is shared by tabs.
router.get('/', requireAuth, async (req, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: 'Authentication required' });
    const [rows] = await db.query(
      'SELECT id, username, name, role, status, profile_image FROM users WHERE id=? LIMIT 1',
      [userId]
    );
    if (!rows.length) return res.status(404).json({ error: 'User not found' });
    res.json({ user: rows[0] });
  } catch (e) {
    console.error('Profile load error:', e);
    res.status(500).json({ error: 'Unable to load profile' });
  }
});

router.patch('/', requireAuth, async (req, res) => {
  try {
    const userId = req.user?.id;
    if (!userId) return res.status(401).json({ error: 'Authentication required' });

    const { username, name, password, profile_image } = req.body || {};
    const fields = [];
    const values = [];

    // Username/login ID is editable by the authenticated user. Keep it unique
    // and never use the browser session as the source of identity.
    if (username !== undefined) {
      const cleanUsername = String(username).trim();
      if (!cleanUsername) return res.status(400).json({ error: 'Username cannot be empty' });
      if (!/^[A-Za-z0-9._-]{3,80}$/.test(cleanUsername)) {
        return res.status(400).json({ error: 'Username must be 3-80 characters and use only letters, numbers, dot, underscore or hyphen' });
      }
      const [existing] = await db.query('SELECT id FROM users WHERE username=? AND id<>? LIMIT 1', [cleanUsername, userId]);
      if (existing.length) return res.status(409).json({ error: 'That username is already in use' });
      fields.push('username=?');
      values.push(cleanUsername);
    }

    // Name is optional: an image-only or password-only update is valid.
    if (name !== undefined) {
      const cleanName = String(name).trim();
      if (!cleanName) return res.status(400).json({ error: 'Name cannot be empty when changing the name' });
      fields.push('name=?');
      values.push(cleanName);
    }

    if (password !== undefined && String(password) !== '') {
      const cleanPassword = String(password);
      if (cleanPassword.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
      fields.push('password_hash=?');
      values.push(await bcrypt.hash(cleanPassword, 12));
    }

    if (profile_image !== undefined) {
      if (profile_image && !String(profile_image).startsWith('data:image/')) {
        return res.status(400).json({ error: 'Profile image must be an image' });
      }
      // Protect the database from accidentally huge base64 payloads.
      if (profile_image && String(profile_image).length > 7 * 1024 * 1024) {
        return res.status(400).json({ error: 'Profile image is too large' });
      }
      fields.push('profile_image=?');
      values.push(profile_image || null);
    }

    if (!fields.length) return res.status(400).json({ error: 'No changes supplied' });

    values.push(userId);
    await db.query(`UPDATE users SET ${fields.join(', ')} WHERE id=?`, values);

    const [rows] = await db.query(
      'SELECT id, username, name, role, status, profile_image FROM users WHERE id=? LIMIT 1',
      [userId]
    );
    if (!rows.length) return res.status(404).json({ error: 'User not found' });

    const updated = rows[0];
    // Keep this tab's in-memory legacy session coherent, but never use it as
    // the source of identity for the profile route.
    if (req.session?.user && String(req.session.user.id) === String(userId)) {
      req.session.user.name = updated.name;
    }

    req.app.get('io')?.emit('profile:updated', { userId: updated.id, user: updated });
    res.json({ message: 'Profile updated', user: updated });
  } catch (e) {
    console.error('Profile update error:', e);
    res.status(500).json({ error: 'Unable to update profile' });
  }
});

module.exports = router;
