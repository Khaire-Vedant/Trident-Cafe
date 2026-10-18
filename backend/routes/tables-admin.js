const router = require('express').Router();
const db = require('../config/db');
const { requireRole } = require('../middleware/auth');

router.post('/', requireRole('admin'), async (req,res)=>{
  try {
    let tableNumber = req.body?.table_number == null || req.body?.table_number === '' ? null : Number(req.body.table_number);
    const capacity = Number(req.body?.capacity || 4);
    if (tableNumber !== null && (!Number.isInteger(tableNumber) || tableNumber < 1)) return res.status(400).json({error:'Invalid table number'});
    if (!Number.isInteger(capacity) || capacity < 1 || capacity > 50) return res.status(400).json({error:'Capacity must be between 1 and 50'});
    if (tableNumber === null) {
      const [nums] = await db.query('SELECT table_number FROM cafe_tables ORDER BY table_number');
      const used = new Set(nums.map(x=>Number(x.table_number))); tableNumber = 1; while (used.has(tableNumber)) tableNumber++;
    }
    const [r] = await db.query('INSERT INTO cafe_tables (table_number,capacity,status) VALUES (?,?,"available")',[tableNumber,capacity]);
    const [table] = await db.query('SELECT * FROM cafe_tables WHERE id=?',[r.insertId]); req.app.get('io')?.emit('table:updated',{action:'created',table:table[0]}); res.status(201).json(table[0]);
  } catch(err){ if(err.code==='ER_DUP_ENTRY') return res.status(409).json({error:'Table number already exists'}); console.error(err); res.status(500).json({error:'Unable to create table'}); }
});

router.patch('/:id', requireRole('admin'), async (req,res)=>{
  try {
    const fields=[],values=[];
    if(req.body.table_number!==undefined){const n=Number(req.body.table_number); if(!Number.isInteger(n)||n<1)return res.status(400).json({error:'Invalid table number'}); fields.push('table_number=?');values.push(n);}
    if(req.body.capacity!==undefined){const n=Number(req.body.capacity); if(!Number.isInteger(n)||n<1||n>50)return res.status(400).json({error:'Invalid capacity'}); fields.push('capacity=?');values.push(n);}
    if(req.body.status!==undefined){if(!['available','occupied','unavailable','reserved','cleaning'].includes(req.body.status))return res.status(400).json({error:'Invalid status'});
      const [[active]]=await db.query("SELECT COUNT(*) AS n FROM orders WHERE table_id=? AND status IN ('pending','preparing','ready','served')",[req.params.id]);
      if(req.body.status==='available' && Number(active.n)>0)return res.status(409).json({error:'This table has an active order and cannot be marked available'});
      if(req.body.status==='unavailable' && Number(active.n)>0)return res.status(409).json({error:'Finish or cancel the active order before marking this table unavailable'});
      fields.push('status=?');values.push(req.body.status);}
    if(!fields.length)return res.status(400).json({error:'No changes supplied'}); values.push(req.params.id);
    const [r]=await db.query(`UPDATE cafe_tables SET ${fields.join(',')} WHERE id=?`,values); if(!r.affectedRows)return res.status(404).json({error:'Table not found'}); const [table] = await db.query('SELECT * FROM cafe_tables WHERE id=?',[req.params.id]); req.app.get('io')?.emit('table:updated',{action:'updated',table:table[0]}); res.json({message:'Table updated',table:table[0]});
  } catch(err){if(err.code==='ER_DUP_ENTRY')return res.status(409).json({error:'Table number already exists'});console.error(err);res.status(500).json({error:'Unable to update table'});}
});

router.delete('/:id', requireRole('admin'), async (req,res)=>{
  try{
    const [[active]] = await db.query(`SELECT COUNT(*) AS n FROM orders WHERE table_id=? AND status IN ('pending','preparing','ready','served')`,[req.params.id]);
    if(Number(active.n)>0)return res.status(409).json({error:'Cannot remove a table with active orders'});
    const [r]=await db.query('DELETE FROM cafe_tables WHERE id=?',[req.params.id]); if(!r.affectedRows)return res.status(404).json({error:'Table not found'}); req.app.get('io')?.emit('table:updated',{action:'deleted',table_id:Number(req.params.id)}); res.json({message:'Table deleted'});
  }catch(err){console.error(err);res.status(500).json({error:'Unable to delete table'});}
});
module.exports=router;
