require('dotenv').config();
const db = require('../backend/config/db');
(async()=>{try{
 const [u]=await db.query("SHOW COLUMNS FROM users LIKE 'profile_image'");
 if(!u.length){await db.query("ALTER TABLE users ADD COLUMN profile_image MEDIUMTEXT NULL AFTER status"); console.log('Added users.profile_image');}
 const [m]=await db.query("SHOW COLUMNS FROM menu_items LIKE 'image'");
 if(m.length && /varchar/i.test(m[0].Type)){await db.query("ALTER TABLE menu_items MODIFY image MEDIUMTEXT NULL"); console.log('Expanded menu_items.image');}
}catch(e){console.error(e);process.exitCode=1}finally{await db.end()}})();
