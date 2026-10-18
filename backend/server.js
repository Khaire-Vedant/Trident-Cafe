require('dotenv').config();
const path = require('path');
const http = require('http');
const express = require('express');
const session = require('express-session');
const cors = require('cors');
const { Server } = require('socket.io');
const crypto = require('crypto');
const db = require('./config/db');

const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: true, credentials: true } });

app.use(cors({ origin: true, credentials: true }));
app.set('io', io);
app.use(express.json({ limit: '6mb' }));
app.use(express.urlencoded({ extended: true }));
if (process.env.NODE_ENV === 'production' && !process.env.SESSION_SECRET) {
  throw new Error('SESSION_SECRET must be configured in production');
}

app.use(session({
  secret: process.env.SESSION_SECRET || 'development-secret-change-me',
  resave: false,
  saveUninitialized: false,
  cookie: {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 8 * 60 * 60 * 1000
  }
}));

app.use('/api/health', require('./routes/health'));
app.use('/api/auth', require('./routes/auth'));
app.use('/api/profile', require('./routes/profile'));
app.use('/api/menu', require('./routes/menu'));
app.use('/api/tables', require('./routes/tables'));
app.use('/api/orders', require('./routes/orders'));
app.use('/api/categories', require('./routes/categories'));
app.use('/api/staff', require('./routes/staff'));
app.use('/api/admin', require('./routes/admin'));
app.use('/api/admin/tables', require('./routes/tables-admin'));

app.get('/api', (_req, res) => res.json({ name: 'Trident Cafe API', version: '1.0.0' }));
app.use(express.static(path.join(__dirname, '..', 'frontend')));
app.get('*', (_req, res) => res.sendFile(path.join(__dirname, '..', 'frontend', 'login.html')));

io.use(async (socket, next) => {
  try {
    const token = socket.handshake.auth?.token || '';
    if (!token) return next(new Error('Authentication required'));
    const tokenHash = crypto.createHash('sha256').update(token).digest('hex');
    const [rows] = await db.query(
      `SELECT u.id, u.username, u.name, u.role, u.status
         FROM auth_sessions s
         JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ? AND s.revoked_at IS NULL AND s.expires_at > NOW()
        LIMIT 1`,
      [tokenHash]
    );
    if (!rows.length || rows[0].status !== 'active') return next(new Error('Authentication required'));
    socket.user = { id: rows[0].id, username: rows[0].username, name: rows[0].name, role: rows[0].role };
    next();
  } catch (error) {
    console.error('Socket authentication error:', error);
    next(new Error('Authentication failed'));
  }
});

io.on('connection', socket => {
  const role = socket.user.role;
  socket.join(`role:${role}`);
  socket.join(`user:${socket.user.id}`);
  socket.on('join-role', requestedRole => {
    // Never trust a client-provided role. Only join the authenticated role room.
    if (requestedRole === role) socket.join(`role:${role}`);
  });
  socket.on('disconnect', () => {});
});

const PORT = Number(process.env.PORT || 3000);
server.listen(PORT, () => console.log(`Trident Cafe running at http://localhost:${PORT}`));
