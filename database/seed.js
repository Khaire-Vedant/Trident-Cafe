require('dotenv').config();
const bcrypt = require('bcryptjs');
const db = require('../backend/config/db');

(async () => {
  const hash = await bcrypt.hash('Admin@123', 12);
  await db.query(`INSERT INTO users (username,name,password_hash,role) VALUES ('admin','System Administrator',?,'admin') ON DUPLICATE KEY UPDATE password_hash=VALUES(password_hash)`, [hash]);
  const staffHash = await bcrypt.hash('Staff@123', 12);
  await db.query(`INSERT INTO users (username,name,password_hash,role) VALUES ('staff','Cafe Staff',?,'staff') ON DUPLICATE KEY UPDATE password_hash=VALUES(password_hash)`, [staffHash]);
  const kitchenHash = await bcrypt.hash('Kitchen@123', 12);
  await db.query(`INSERT INTO users (username,name,password_hash,role) VALUES ('kitchen','Kitchen Staff',?,'kitchen') ON DUPLICATE KEY UPDATE password_hash=VALUES(password_hash)`, [kitchenHash]);

  for (const category of ['Coffee','Food','Desserts']) {
    await db.query('INSERT IGNORE INTO categories (name) VALUES (?)', [category]);
  }

  const [cats] = await db.query('SELECT id,name FROM categories');
  const category = Object.fromEntries(cats.map(c => [c.name, c.id]));
  const items = [
    ['Coffee','Latte','Classic hot latte',140,'latte.jpg'],
    ['Food','Burger','Cafe signature burger',220,'burger.jpg'],
    ['Food','Pizza','Freshly baked pizza',280,'pizza.jpg'],
    ['Food','Pasta','Creamy cafe pasta',240,'pasta.jpg'],
    ['Food','Chicken Pizza','Chicken loaded pizza',320,'chickenpizza.jpg'],
    ['Desserts','Brownie','Warm chocolate brownie',120,'brownie.jpg']
  ];
  for (const [cat,name,description,price,image] of items) {
    await db.query('INSERT INTO menu_items (category_id,name,description,price,image) SELECT ?,?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM menu_items WHERE name = ?)', [category[cat],name,description,price,image,name]);
  }
  for (let i=1;i<=12;i++) await db.query('INSERT IGNORE INTO cafe_tables (table_number,capacity) VALUES (?,?)', [i, i <= 8 ? 4 : 6]);
  console.log('Seed complete. Demo passwords: Admin@123 / Staff@123 / Kitchen@123');
  process.exit(0);
})().catch(err => { console.error(err); process.exit(1); });
