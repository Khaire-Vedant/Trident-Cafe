const router = require('express').Router();
const db = require('../config/db');
const { requireRole } = require('../middleware/auth');

router.get('/', requireRole('admin'), async (_req, res) => {
  try {
    const [rows] = await db.query(`SELECT c.id, c.name, COUNT(m.id) AS item_count
      FROM categories c LEFT JOIN menu_items m ON m.category_id=c.id
      GROUP BY c.id ORDER BY c.name`);
    res.json(rows);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Unable to load categories' }); }
});

router.post('/', requireRole('admin'), async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim();
    if (!name) return res.status(400).json({ error: 'Category name is required' });
    const [result] = await db.query('INSERT INTO categories (name) VALUES (?)', [name]);
    res.status(201).json({ id: result.insertId, name });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Category already exists' });
    console.error(err); res.status(500).json({ error: 'Unable to create category' });
  }
});

router.patch('/:id', requireRole('admin'), async (req, res) => {
  try {
    const name = String(req.body?.name || '').trim();
    if (!name) return res.status(400).json({ error: 'Category name is required' });
    await db.query('UPDATE categories SET name=? WHERE id=?', [name, req.params.id]);
    res.json({ message: 'Category updated' });
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Category already exists' });
    console.error(err); res.status(500).json({ error: 'Unable to update category' });
  }
});

router.delete('/:id', requireRole('admin'), async (req, res) => {
  try {
    await db.query('DELETE FROM categories WHERE id=?', [req.params.id]);
    res.json({ message: 'Category deleted; linked menu items are now uncategorized' });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Unable to delete category' }); }
});

module.exports = router;
