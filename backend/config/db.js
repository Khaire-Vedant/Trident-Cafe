
const mysql = require('mysql2/promise');
const fs = require('fs');
const path = require('path');

require('dotenv').config();

const isProduction = process.env.NODE_ENV === 'production';

const sslConfig = process.env.DB_SSL_CA_FILE
  ? {
      ca: fs.readFileSync(
        path.resolve(process.env.DB_SSL_CA_FILE),
        'utf8'
      ),
      rejectUnauthorized: true
    }
  : isProduction
    ? { rejectUnauthorized: true }
    : undefined;

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  port: Number(process.env.DB_PORT || 3306),
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || '',
  database: process.env.DB_NAME || 'trident_cafe',
  ...(sslConfig ? { ssl: sslConfig } : {}),
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0
});

module.exports = pool;
