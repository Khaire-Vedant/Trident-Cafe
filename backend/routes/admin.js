const router = require('express').Router();
const db = require('../config/db');
const { requireRole } = require('../middleware/auth');

router.get('/dashboard', requireRole('admin'), async (_req, res) => {
  try {
    const [[revenue]] = await db.query(`SELECT COALESCE(SUM(amount),0) AS value FROM payments WHERE status='paid' AND DATE(paid_at)=CURDATE()`);
    const [[orders]] = await db.query(`SELECT COUNT(*) AS value FROM orders WHERE DATE(created_at)=CURDATE()`);
    const [[active]] = await db.query(`SELECT COUNT(*) AS value FROM orders WHERE status IN ('pending','preparing','ready','served')`);
    const [[staff]] = await db.query(`SELECT COUNT(*) AS value FROM users WHERE role IN ('staff','kitchen') AND status='active'`);
    const [[menu]] = await db.query(`SELECT COUNT(*) AS value FROM menu_items`);
    const [[tables]] = await db.query(`SELECT COUNT(*) AS value FROM cafe_tables`);
    const [[occupied]] = await db.query(`SELECT COUNT(*) AS value FROM cafe_tables WHERE status='occupied'`);
    const [recent] = await db.query(`SELECT o.id,t.table_number,o.status,o.total,o.created_at FROM orders o LEFT JOIN cafe_tables t ON t.id=o.table_id ORDER BY o.created_at DESC LIMIT 10`);
    res.json({ revenue: Number(revenue.value), orders: Number(orders.value), activeOrders: Number(active.value), staff: Number(staff.value), menu: Number(menu.value), tables: Number(tables.value), occupied: Number(occupied.value), recent });
  } catch (err) { console.error('Admin dashboard error:', err); res.status(500).json({ error: 'Unable to load dashboard' }); }
});

module.exports = router;
