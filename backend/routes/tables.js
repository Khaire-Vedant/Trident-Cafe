const router = require('express').Router();
const db = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');

router.get('/', requireAuth, async (_req, res) => {
  const [rows] = await db.query('SELECT * FROM cafe_tables ORDER BY table_number');
  res.json(rows);
});

router.patch('/:id/status', requireRole('admin','staff'), async (req, res) => {
  const { status } = req.body;
  const allowed = ['available','occupied','unavailable','reserved','cleaning'];
  if (!allowed.includes(status)) return res.status(400).json({ error: 'Invalid table status' });
  const [[active]] = await db.query("SELECT COUNT(*) AS n FROM orders WHERE table_id=? AND status IN ('pending','preparing','ready','served')", [req.params.id]);
  if (status === 'available' && Number(active.n) > 0) return res.status(409).json({ error:'This table has an active order and cannot be marked available' });
  if (status === 'unavailable' && Number(active.n) > 0) return res.status(409).json({ error:'Finish or cancel the active order before marking this table unavailable' });
  const [result] = await db.query('UPDATE cafe_tables SET status = ? WHERE id = ?', [status, req.params.id]);
  if (!result.affectedRows) return res.status(404).json({ error:'Table not found' });
  const [table] = await db.query('SELECT * FROM cafe_tables WHERE id=?',[req.params.id]);
  req.app.get('io')?.emit('table:updated',{action:'updated',table:table[0]});
  res.json({ message: 'Table status updated', table:table[0] });
});

module.exports = router;
