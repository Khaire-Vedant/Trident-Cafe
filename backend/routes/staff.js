const router = require('express').Router();
const bcrypt = require('bcryptjs');
const db = require('../config/db');
const { requireRole } = require('../middleware/auth');


router.get('/dashboard', requireRole('staff'), async (req,res)=>{
 try{
  const id=req.user.id;
  const [[active]]=await db.query(`SELECT COUNT(*) value FROM orders WHERE staff_id=? AND status IN ('pending','preparing','ready','served')`,[id]);
  const [[served]]=await db.query(`SELECT COUNT(*) value FROM orders WHERE staff_id=? AND status='completed' AND DATE(updated_at)=CURDATE()`,[id]);
  const [[sales]]=await db.query(`SELECT COALESCE(SUM(p.amount),0) value FROM payments p JOIN orders o ON o.id=p.order_id WHERE o.staff_id=? AND p.status='paid' AND DATE(p.paid_at)=CURDATE()`,[id]);
  const [[tables]]=await db.query(`SELECT COUNT(*) value FROM cafe_tables WHERE status='occupied'`);
  res.json({activeOrders:Number(active.value),servedToday:Number(served.value),salesToday:Number(sales.value),occupiedTables:Number(tables.value)});
 }catch(err){console.error('Staff dashboard error:',err);res.status(500).json({error:'Unable to load staff dashboard'})}
});

router.get('/', requireRole('admin'), async (_req, res) => {
  try {
    const [rows] = await db.query(`SELECT id, username, name, role, status, created_at
      FROM users WHERE role IN ('staff','kitchen') ORDER BY created_at DESC`);
    res.json(rows);
  } catch (err) { console.error(err); res.status(500).json({ error: 'Unable to load staff' }); }
});

router.post('/', requireRole('admin'), async (req, res) => {
  try {
    const { name, username, password, role } = req.body || {};
    if (!name?.trim() || !username?.trim() || !password || !['staff','kitchen'].includes(role))
      return res.status(400).json({ error: 'Name, username, password and valid role are required' });
    if (password.length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
    const hash = await bcrypt.hash(password, 12);
    const [result] = await db.query('INSERT INTO users (name,username,password_hash,role,status) VALUES (?,?,?,? ,"active")',
      [name.trim(), username.trim(), hash, role]);
    const [created] = await db.query('SELECT id,username,name,role,status,created_at FROM users WHERE id=?',[result.insertId]); req.app.get('io')?.emit('staff:updated',{action:'created',staff:created[0]}); res.status(201).json(created[0]);
  } catch (err) {
    if (err.code === 'ER_DUP_ENTRY') return res.status(409).json({ error: 'Username already exists' });
    console.error(err); res.status(500).json({ error: 'Unable to create staff account' });
  }
});

router.patch('/:id', requireRole('admin'), async (req, res) => {
  try {
    const { name, role, status, password } = req.body || {};
    const fields = [], values = [];
    if (name !== undefined) { if (!String(name).trim()) return res.status(400).json({ error: 'Name cannot be empty' }); fields.push('name=?'); values.push(String(name).trim()); }
    if (role !== undefined) { if (!['staff','kitchen'].includes(role)) return res.status(400).json({ error: 'Invalid role' }); fields.push('role=?'); values.push(role); }
    if (status !== undefined) { if (!['active','on_leave','inactive'].includes(status)) return res.status(400).json({ error: 'Invalid status' }); fields.push('status=?'); values.push(status); }
    if (password !== undefined) { if (String(password).length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' }); fields.push('password_hash=?'); values.push(await bcrypt.hash(String(password), 12)); }
    if (!fields.length) return res.status(400).json({ error: 'No changes supplied' });
    values.push(req.params.id);
    const [result] = await db.query(`UPDATE users SET ${fields.join(',')} WHERE id=? AND role IN ('staff','kitchen')`, values);
    if (!result.affectedRows) return res.status(404).json({ error: 'Staff member not found' });
    const [updated] = await db.query('SELECT id,username,name,role,status,created_at FROM users WHERE id=?',[req.params.id]); req.app.get('io')?.emit('staff:updated',{action:'updated',staff:updated[0]}); res.json({ message: 'Staff account updated', staff:updated[0] });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Unable to update staff account' }); }
});

router.delete('/:id', requireRole('admin'), async (req, res) => {
  try {
    const [result] = await db.query('UPDATE users SET status="inactive" WHERE id=? AND role IN ("staff","kitchen")', [req.params.id]);
    if (!result.affectedRows) return res.status(404).json({ error: 'Staff member not found' });
    const [updated] = await db.query('SELECT id,username,name,role,status,created_at FROM users WHERE id=?',[req.params.id]); req.app.get('io')?.emit('staff:updated',{action:'updated',staff:updated[0]}); res.json({ message: 'Staff account deactivated', staff:updated[0] });
  } catch (err) { console.error(err); res.status(500).json({ error: 'Unable to deactivate staff account' }); }
});

module.exports = router;
