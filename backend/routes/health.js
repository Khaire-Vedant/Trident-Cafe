const router = require('express').Router();
const db = require('../config/db');

router.get('/', async (_req, res) => {
  try {
    await db.query('SELECT 1');
    res.json({ status: 'ok', database: 'connected', service: 'Trident Cafe API' });
  } catch (err) {
    res.status(503).json({ status: 'error', database: 'unavailable', message: err.message });
  }
});

module.exports = router;
