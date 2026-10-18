const router = require('express').Router();
const db = require('../config/db');
const { requireAuth, requireRole } = require('../middleware/auth');

const TAX_RATE = 0.05;
const KITCHEN_STATUSES = ['pending', 'preparing', 'ready'];
const ALL_STATUSES = ['pending', 'preparing', 'ready', 'served', 'completed', 'cancelled'];

function emit(event, payload) {
  const io = router.app?.get('io');
  if (io) io.emit(event, payload);
}

router.get('/', requireAuth, async (req, res) => {
  try {
    const status = req.query.status;
    const mine = req.query.mine === 'true';
    const params = [];
    const where = [];
    if (status) {
      if (!ALL_STATUSES.includes(status)) return res.status(400).json({ error: 'Invalid status' });
      where.push('o.status = ?'); params.push(status);
    }
    if (mine) { where.push('o.staff_id = ?'); params.push(req.user.id); }
    if (req.user.role === 'kitchen') {
      // All Chefs see only unclaimed new tickets; a claimed ticket is visible only to its owner.
      where.push("o.status IN ('pending','preparing','ready') AND ((o.status='pending' AND o.kitchen_claimed_by IS NULL) OR o.kitchen_claimed_by=?)");
      params.push(req.user.id);
    }
    const sql = `SELECT o.id, o.table_id, t.table_number, o.staff_id, u.name AS staff_name,
      o.kitchen_claimed_by, o.kitchen_claimed_at, chef.name AS chef_name,
      o.status, o.subtotal, o.tax, o.total, o.notes, o.created_at, o.updated_at,
      JSON_ARRAYAGG(JSON_OBJECT('id', oi.id, 'menu_item_id', oi.menu_item_id, 'name', m.name,
        'quantity', oi.quantity, 'unit_price', oi.unit_price, 'notes', oi.notes)) AS items
      FROM orders o
      LEFT JOIN cafe_tables t ON t.id=o.table_id
      LEFT JOIN users u ON u.id=o.staff_id
      LEFT JOIN users chef ON chef.id=o.kitchen_claimed_by
      JOIN order_items oi ON oi.order_id=o.id
      JOIN menu_items m ON m.id=oi.menu_item_id
      ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      GROUP BY o.id ORDER BY o.created_at DESC`;
    const [rows] = await db.query(sql, params);
    res.json(rows.map(r => ({ ...r, items: typeof r.items === 'string' ? JSON.parse(r.items) : r.items })));
  } catch (err) {
    console.error('Get orders error:', err);
    res.status(500).json({ error: 'Unable to load orders' });
  }
});

router.get('/sales', requireAuth, async (req,res)=>{
  try {
    const from = req.query.from || null, to = req.query.to || null;
    const where=[]; const params=[];
    if(from){ where.push('DATE(p.paid_at) >= ?'); params.push(from); }
    if(to){ where.push('DATE(p.paid_at) <= ?'); params.push(to); }
    const filter=where.length?'WHERE '+where.join(' AND '):'';
    const paidWhere = ["p.status='paid'", ...where];
    const paidFilter = 'WHERE ' + paidWhere.join(' AND ');
    const [[summary]] = await db.query(`SELECT COALESCE(SUM(p.amount),0) revenue, COUNT(*) transactions FROM payments p ${paidFilter}`,params);
    const [methodRows] = await db.query(`SELECT p.method, COALESCE(SUM(p.amount),0) amount, COUNT(*) transactions FROM payments p ${paidFilter} GROUP BY p.method ORDER BY p.method`,params);
    const [rows] = await db.query(`SELECT p.paid_at,p.order_id AS id,t.table_number,u.name AS staff_name,chef.name AS chef_name,p.amount,p.method,p.status,o.status AS order_status FROM payments p JOIN orders o ON o.id=p.order_id LEFT JOIN cafe_tables t ON t.id=o.table_id LEFT JOIN users u ON u.id=o.staff_id LEFT JOIN users chef ON chef.id=o.kitchen_claimed_by ${paidFilter} ORDER BY p.paid_at DESC`,params);
    res.json({revenue:Number(summary.revenue),transactions:Number(summary.transactions),byMethod:methodRows.map(x=>({method:x.method,amount:Number(x.amount),transactions:Number(x.transactions)})),sales:rows});
  } catch(err){ console.error('Sales error:',err); res.status(500).json({error:'Unable to load sales records'}); }
});

router.get('/history', requireAuth, async (req,res)=>{
  try {
    const params=[]; const where=[];
    if(req.user.role==='staff'){where.push('o.staff_id=?');params.push(req.user.id)}
    // Kitchen history is a per-account production log: show orders on which this
    // authenticated chef recorded a kitchen status change. Live tickets remain shared.
    if(req.user.role==='kitchen'){
      where.push(`EXISTS (SELECT 1 FROM order_status_history kh WHERE kh.order_id=o.id AND kh.changed_by=? AND kh.status IN ('preparing','ready'))`);
      params.push(req.user.id);
    }
    if(req.query.date){where.push('DATE(o.created_at)=?');params.push(req.query.date)}
    const [rows]=await db.query(`SELECT o.id,t.table_number,u.name AS staff_name,o.status,o.total,o.created_at,
      GROUP_CONCAT(CONCAT(m.name,' x',oi.quantity) ORDER BY oi.id SEPARATOR ', ') AS items,
      p.paid_at,p.method
      FROM orders o LEFT JOIN cafe_tables t ON t.id=o.table_id LEFT JOIN users u ON u.id=o.staff_id
      JOIN order_items oi ON oi.order_id=o.id JOIN menu_items m ON m.id=oi.menu_item_id LEFT JOIN payments p ON p.order_id=o.id
      ${where.length?'WHERE '+where.join(' AND '):''} GROUP BY o.id ORDER BY o.created_at DESC LIMIT 200`,params);
    res.json(rows);
  }catch(err){console.error('History error:',err);res.status(500).json({error:'Unable to load history'})}
});

router.get('/:id', requireAuth, async (req, res) => {
  try {
    const [rows] = await db.query(`SELECT o.id, o.table_id, t.table_number, o.staff_id, u.name AS staff_name,
      o.status, o.subtotal, o.tax, o.total, o.notes, o.created_at, o.updated_at
      FROM orders o LEFT JOIN cafe_tables t ON t.id=o.table_id LEFT JOIN users u ON u.id=o.staff_id WHERE o.id=?`, [req.params.id]);
    if (!rows.length) return res.status(404).json({ error: 'Order not found' });
    const [items] = await db.query(`SELECT oi.id, oi.menu_item_id, m.name, oi.quantity, oi.unit_price, oi.notes
      FROM order_items oi JOIN menu_items m ON m.id=oi.menu_item_id WHERE oi.order_id=? ORDER BY oi.id`, [req.params.id]);
    res.json({ ...rows[0], items });
  } catch (err) {
    console.error('Get order error:', err);
    res.status(500).json({ error: 'Unable to load order' });
  }
});

router.post('/', requireRole('staff'), async (req, res) => {
  const { table_id, items, notes = '' } = req.body || {};
  if (!Number.isInteger(Number(table_id)) || !Array.isArray(items) || !items.length) {
    return res.status(400).json({ error: 'Table and at least one item are required' });
  }

  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [tables] = await conn.query('SELECT id, table_number, status FROM cafe_tables WHERE id=? FOR UPDATE', [table_id]);
    if (!tables.length) throw Object.assign(new Error('Table not found'), { status: 404 });
    if (['unavailable','reserved','cleaning'].includes(tables[0].status)) throw Object.assign(new Error('Table is not available'), { status: 409 });

    const normalized = items.map(x => ({ id: Number(x.menu_item_id), quantity: Number(x.quantity), notes: String(x.notes || '').slice(0,255) }))
      .filter(x => Number.isInteger(x.id) && Number.isInteger(x.quantity) && x.quantity > 0);
    if (!normalized.length) throw Object.assign(new Error('Invalid order items'), { status: 400 });

    const ids = [...new Set(normalized.map(x => x.id))];
    const placeholders = ids.map(() => '?').join(',');
    const [menu] = await conn.query(`SELECT id,name,price,status FROM menu_items WHERE id IN (${placeholders}) FOR SHARE`, ids);
    const byId = new Map(menu.map(m => [m.id, m]));
    for (const item of normalized) {
      if (!byId.has(item.id)) throw Object.assign(new Error(`Menu item ${item.id} not found`), { status: 400 });
      if (byId.get(item.id).status !== 'active') throw Object.assign(new Error(`${byId.get(item.id).name} is currently unavailable`), { status: 409 });
    }

    const subtotal = normalized.reduce((sum, item) => sum + Number(byId.get(item.id).price) * item.quantity, 0);
    const tax = Math.round(subtotal * TAX_RATE * 100) / 100;
    const total = Math.round((subtotal + tax) * 100) / 100;

    const [result] = await conn.query(`INSERT INTO orders (table_id,staff_id,status,subtotal,tax,total,notes) VALUES (?,?, 'pending',?,?,?,?)`,
      [table_id, req.user.id, subtotal, tax, total, notes]);
    const orderId = result.insertId;
    for (const item of normalized) {
      await conn.query('INSERT INTO order_items (order_id,menu_item_id,quantity,unit_price,notes) VALUES (?,?,?,?,?)',
        [orderId, item.id, item.quantity, byId.get(item.id).price, item.notes]);
    }
    await conn.query('INSERT INTO order_status_history (order_id,status,changed_by) VALUES (?,?,?)', [orderId,'pending',req.user.id]);
    await conn.query('UPDATE cafe_tables SET status="occupied" WHERE id=?', [table_id]);
    await conn.commit();

    const [order] = await db.query(`SELECT o.id,o.table_id,t.table_number,o.status,o.subtotal,o.tax,o.total,o.notes,o.created_at FROM orders o JOIN cafe_tables t ON t.id=o.table_id WHERE o.id=?`, [orderId]);
    const [orderItems] = await db.query(`SELECT oi.id,oi.menu_item_id,m.name,oi.quantity,oi.unit_price,oi.notes FROM order_items oi JOIN menu_items m ON m.id=oi.menu_item_id WHERE oi.order_id=?`, [orderId]);
    const payload = { ...order[0], items: orderItems };
    const io = req.app.get('io');
    io?.emit('order:created', payload);
    io?.emit('table:updated', { action:'updated', table_id:Number(table_id), status:'occupied' });
    res.status(201).json(payload);
  } catch (err) {
    await conn.rollback();
    console.error('Create order error:', err);
    res.status(err.status || 500).json({ error: err.message || 'Unable to create order' });
  } finally { conn.release(); }
});

router.post('/:id/claim', requireRole('kitchen'), async (req, res) => {
  const orderId = Number(req.params.id);
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query('SELECT id,table_id,status,kitchen_claimed_by,staff_id FROM orders WHERE id=? FOR UPDATE', [orderId]);
    if (!rows.length) throw Object.assign(new Error('Order not found'), { status: 404 });
    const order = rows[0];
    if (order.status !== 'pending') throw Object.assign(new Error('Only new, unclaimed orders can be claimed'), { status: 409 });
    if (order.kitchen_claimed_by != null) throw Object.assign(new Error('Another Chef has already claimed this order'), { status: 409 });
    await conn.query('UPDATE orders SET kitchen_claimed_by=?, kitchen_claimed_at=NOW(), status="preparing" WHERE id=? AND kitchen_claimed_by IS NULL AND status="pending"', [req.user.id, orderId]);
    await conn.query('INSERT INTO order_status_history (order_id,status,changed_by) VALUES (?,?,?)', [orderId, 'preparing', req.user.id]);
    const [claimed] = await conn.query(`SELECT o.id,o.table_id,t.table_number,o.staff_id,u.name AS staff_name,o.kitchen_claimed_by,o.kitchen_claimed_at,chef.name AS chef_name,o.status,o.subtotal,o.tax,o.total,o.notes,o.created_at,o.updated_at FROM orders o LEFT JOIN cafe_tables t ON t.id=o.table_id LEFT JOIN users u ON u.id=o.staff_id LEFT JOIN users chef ON chef.id=o.kitchen_claimed_by WHERE o.id=?`, [orderId]);
    await conn.commit();
    req.app.get('io')?.emit('order:updated', claimed[0]);
    req.app.get('io')?.emit('order:claimed', claimed[0]);
    res.json(claimed[0]);
  } catch (err) {
    await conn.rollback();
    if (err.code === 'ER_LOCK_DEADLOCK') return res.status(409).json({ error: 'Another Chef claimed this order first. Refresh the queue.' });
    res.status(err.status || 500).json({ error: err.message || 'Unable to claim order' });
  } finally { conn.release(); }
});

router.patch('/:id/status', requireRole('staff','kitchen','admin'), async (req, res) => {
  const status = req.body?.status;
  if (!ALL_STATUSES.includes(status)) return res.status(400).json({ error: 'Invalid order status' });
  if (req.user.role === 'kitchen' && !KITCHEN_STATUSES.includes(status)) return res.status(403).json({ error: 'Kitchen cannot set that status' });
  if (req.user.role === 'staff' && KITCHEN_STATUSES.includes(status)) return res.status(403).json({ error: 'Staff cannot change kitchen preparation status' });
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query('SELECT id,table_id,status,kitchen_claimed_by,staff_id FROM orders WHERE id=? FOR UPDATE', [req.params.id]);
    if (!rows.length) throw Object.assign(new Error('Order not found'), { status: 404 });
    const order = rows[0];
    const current = order.status;
    const transitions = { pending:['preparing','cancelled'], preparing:['ready','cancelled'], ready:['served','completed'], served:['completed'], completed:[], cancelled:[] };
    if (req.user.role === 'kitchen') {
      if (status === 'preparing') throw Object.assign(new Error('Use Claim & Start to take ownership of a new order'), { status: 409 });
      if (status === 'ready' && Number(order.kitchen_claimed_by) !== Number(req.user.id)) throw Object.assign(new Error('Only the Chef who claimed this order can mark it Ready'), { status: 403 });
      if (current === 'preparing' && Number(order.kitchen_claimed_by) !== Number(req.user.id)) throw Object.assign(new Error('This order belongs to another Chef'), { status: 403 });
    }
    if (current !== status && !(transitions[current] || []).includes(status)) throw Object.assign(new Error(`Cannot change order from ${current} to ${status}`), { status: 409 });
    await conn.query('UPDATE orders SET status=? WHERE id=?', [status, req.params.id]);
    await conn.query('INSERT INTO order_status_history (order_id,status,changed_by) VALUES (?,?,?)', [req.params.id,status,req.user.id]);
    if (status === 'completed' || status === 'cancelled') await conn.query('UPDATE cafe_tables SET status="available" WHERE id=?', [order.table_id]);
    const [updated] = await conn.query(`SELECT o.id,o.table_id,t.table_number,o.staff_id,u.name AS staff_name,o.kitchen_claimed_by,o.kitchen_claimed_at,chef.name AS chef_name,o.status,o.subtotal,o.tax,o.total,o.updated_at FROM orders o LEFT JOIN cafe_tables t ON t.id=o.table_id LEFT JOIN users u ON u.id=o.staff_id LEFT JOIN users chef ON chef.id=o.kitchen_claimed_by WHERE o.id=?`, [req.params.id]);
    await conn.commit();
    const io = req.app.get('io');
    io?.emit('order:updated', updated[0]);
    if (status === 'ready' && order.staff_id) {
      io?.to(`user:${order.staff_id}`).emit('order:ready', { order_id:Number(order.id), table_number:updated[0].table_number, chef_name:updated[0].chef_name, status:'ready' });
    }
    if (status === 'completed' || status === 'cancelled') io?.emit('table:updated', { action:'updated', table_id:Number(order.table_id), status:'available' });
    res.json(updated[0]);
  } catch (err) {
    await conn.rollback();
    res.status(err.status || 500).json({ error: err.message || 'Unable to update order' });
  } finally { conn.release(); }
});

router.post('/:id/payment', requireRole('staff','admin'), async (req, res) => {
  const method = req.body?.method;
  if (!['cash','card','upi'].includes(method)) return res.status(400).json({ error:'Payment method must be cash, card or upi' });
  const conn = await db.getConnection();
  try {
    await conn.beginTransaction();
    const [orders] = await conn.query('SELECT id,table_id,total,status FROM orders WHERE id=? FOR UPDATE', [req.params.id]);
    if (!orders.length) throw Object.assign(new Error('Order not found'), { status:404 });
    const order = orders[0];
    if (!['ready','served'].includes(order.status)) throw Object.assign(new Error('Order must be ready or served before payment'), { status:409 });
    const [existing] = await conn.query('SELECT id FROM payments WHERE order_id=?', [order.id]);
    if (existing.length) throw Object.assign(new Error('Order is already paid'), { status:409 });
    await conn.query('INSERT INTO payments (order_id,amount,method,status) VALUES (?,?,?,"paid")', [order.id,order.total,method]);
    await conn.query('UPDATE orders SET status="completed" WHERE id=?', [order.id]);
    await conn.query('INSERT INTO order_status_history (order_id,status,changed_by) VALUES (?,?,?)', [order.id,'completed',req.user.id]);
    await conn.query('UPDATE cafe_tables SET status="available" WHERE id=?', [order.table_id]);
    await conn.commit();
    const [paidOrder] = await db.query(`SELECT o.id,o.table_id,t.table_number,o.staff_id,u.name AS staff_name,o.kitchen_claimed_by,chef.name AS chef_name,o.status,o.total,o.created_at,p.method,p.amount,p.paid_at FROM orders o LEFT JOIN cafe_tables t ON t.id=o.table_id LEFT JOIN users u ON u.id=o.staff_id LEFT JOIN users chef ON chef.id=o.kitchen_claimed_by JOIN payments p ON p.order_id=o.id WHERE o.id=?`,[order.id]);
    const payload = { order_id: order.id, status:'completed', method, amount:Number(order.total), order:paidOrder[0] };
    const io = req.app.get('io'); io?.emit('order:paid', payload); io?.emit('order:updated', paidOrder[0]); io?.emit('table:updated', { action:'updated', table_id:Number(order.table_id), status:'available' });
    res.json(payload);
  } catch (err) {
    await conn.rollback();
    console.error('Payment error:',err);
    res.status(err.status || 500).json({ error:err.message || 'Unable to process payment' });
  } finally { conn.release(); }
});

router.get('/:id/history', requireAuth, async (req,res)=>{
  try { const [rows]=await db.query(`SELECT h.id,h.status,h.changed_at,u.name AS changed_by_name FROM order_status_history h LEFT JOIN users u ON u.id=h.changed_by WHERE h.order_id=? ORDER BY h.changed_at`,[req.params.id]); res.json(rows); }
  catch(err){ res.status(500).json({error:'Unable to load order history'}); }
});

module.exports = router;
