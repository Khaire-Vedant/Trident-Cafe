require('dotenv').config();
const db = require('../backend/config/db');

(async () => {
  try {
    const [cols] = await db.query("SHOW COLUMNS FROM menu_items LIKE 'status'");
    if (!cols.length) {
      await db.query("ALTER TABLE menu_items ADD COLUMN status ENUM('active','out_of_stock','inactive') NOT NULL DEFAULT 'active' AFTER image");
      await db.query("UPDATE menu_items SET status = CASE WHEN available = 1 THEN 'active' ELSE 'out_of_stock' END");
      console.log('Added menu_items.status and migrated existing availability.');
    } else {
      console.log('menu_items.status already exists; no schema change needed.');
    }
  } catch (err) {
    console.error('Menu status migration failed:', err);
    process.exitCode = 1;
  } finally {
    await db.end();
  }
})();
