const router = require('express').Router();
const db = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');

const VALID_STATUS = ['active', 'out_of_stock', 'inactive'];

router.get('/', requireAuth, async (_req, res) => {
  try {
    const [rows] = await db.query(`SELECT m.id, m.name, m.description, m.price, m.image, m.status,
      (m.status = 'active') AS available, c.name AS category
      FROM menu_items m LEFT JOIN categories c ON c.id = m.category_id
      ORDER BY c.name, m.name`);
    res.json(rows);
  } catch (err) {
    console.error('Get menu error:', err);
    res.status(500).json({ error: 'Unable to load menu' });
  }
});

router.post('/', requireRole('admin'), async (req, res) => {
  try {
    const { category_id, name, description = '', price, image = '', status = 'active' } = req.body;
    if (!name || price == null) return res.status(400).json({ error: 'Name and price are required' });
    if (!VALID_STATUS.includes(status)) return res.status(400).json({ error: 'Invalid menu status' });
    const [result] = await db.query(
      'INSERT INTO menu_items (category_id,name,description,price,image,status,available) VALUES (?,?,?,?,?,?,?)',
      [category_id || null, name, description, price, image, status, status === 'active' ? 1 : 0]
    );
    const [created] = await db.query(`SELECT m.id,m.name,m.description,m.price,m.image,m.status,(m.status='active') AS available,c.name AS category FROM menu_items m LEFT JOIN categories c ON c.id=m.category_id WHERE m.id=?`, [result.insertId]);
    req.app.get('io')?.emit('menu:updated', { action:'created', item: created[0] });
    res.status(201).json({ ...created[0], message: 'Menu item created' });
  } catch (err) {
    console.error('Create menu error:', err);
    res.status(500).json({ error: 'Unable to create menu item' });
  }
});

router.patch('/:id', requireRole('admin'), async (req, res) => {
  try {
    const allowed = ['category_id', 'name', 'description', 'price', 'image', 'status'];
    const fields = [];
    const values = [];
    for (const key of allowed) {
      if (req.body[key] !== undefined) {
        if (key === 'status' && !VALID_STATUS.includes(req.body[key])) return res.status(400).json({ error: 'Invalid menu status' });
        fields.push(`${key} = ?`);
        values.push(req.body[key]);
      }
    }
    if (req.body.status !== undefined) {
      fields.push('available = ?');
      values.push(req.body.status === 'active' ? 1 : 0);
    }
    if (!fields.length) return res.status(400).json({ error: 'No changes supplied' });
    values.push(req.params.id);
    const [result] = await db.query(`UPDATE menu_items SET ${fields.join(', ')} WHERE id = ?`, values);
    if (!result.affectedRows) return res.status(404).json({ error: 'Menu item not found' });
    const [updated] = await db.query(`SELECT m.id,m.name,m.description,m.price,m.image,m.status,(m.status='active') AS available,c.name AS category FROM menu_items m LEFT JOIN categories c ON c.id=m.category_id WHERE m.id=?`, [req.params.id]);
    req.app.get('io')?.emit('menu:updated', { action:'updated', item: updated[0] });
    res.json({ ...updated[0], message: 'Menu item updated' });
  } catch (err) {
    console.error('Update menu error:', err);
    res.status(500).json({ error: 'Unable to update menu item' });
  }
});

router.delete('/:id', requireRole('admin'), async (req, res) => {
  try {
    const [result] = await db.query("UPDATE menu_items SET status='inactive', available=0 WHERE id=?", [req.params.id]);
    if (!result.affectedRows) return res.status(404).json({ error: 'Menu item not found' });
    const [updated] = await db.query(`SELECT m.id,m.name,m.description,m.price,m.image,m.status,(m.status='active') AS available,c.name AS category FROM menu_items m LEFT JOIN categories c ON c.id=m.category_id WHERE m.id=?`, [req.params.id]);
    req.app.get('io')?.emit('menu:updated', { action:'archived', item: updated[0] });
    res.json({ ...updated[0], message: 'Menu item set to Inactive' });
  } catch (err) {
    console.error('Archive menu error:', err);
    res.status(500).json({ error: 'Unable to archive menu item' });
  }
});

module.exports = router;
