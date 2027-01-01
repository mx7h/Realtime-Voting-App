require('dotenv').config();
const fs = require('fs');
const express = require('express');
const http = require('http');
const mongoose = require('mongoose');
const { Server } = require('socket.io');
const cors = require('cors');
const path = require('path');
const connectDB = require('./db');
const pollRoutes = require('./routes/polls');
const createLimiter = require('./rateLimit');
const { castVote, isPollId } = require('./pollService');

// Treat any `$operator` inside a query filter as a plain value (blocks NoSQL injection).
mongoose.set('sanitizeFilter', true);

// A bad message from one client must never take the whole server down.
process.on('unhandledRejection', (err) => console.error('Unhandled rejection:', err));

// Connect to MongoDB
connectDB();

const app = express();
const httpServer = http.createServer(app);

const isProduction = process.env.NODE_ENV === 'production';
const buildPath = path.join(__dirname, '../client/build');
const serveBuild = isProduction || fs.existsSync(path.join(buildPath, 'index.html'));

// In development the React dev server runs on another port; set CLIENT_ORIGIN to allow other origins.
const allowedOrigin = process.env.CLIENT_ORIGIN || (isProduction ? false : 'http://localhost:3000');

if (isProduction) app.set('trust proxy', 1);

// Socket.io with CORS
const io = new Server(httpServer, {
  cors: { origin: allowedOrigin, methods: ['GET', 'POST'] },
});
app.set('io', io);

// Middleware
app.use(cors({ origin: allowedOrigin }));
app.use(express.json({ limit: '10kb' }));

// REST Routes
app.use('/api/polls', pollRoutes);
app.use('/api', (req, res) => res.status(404).json({ message: 'Not found' }));

// Serve the React build when it exists (production, or after `npm run build`)
if (serveBuild) {
  app.use(express.static(buildPath));
  // Catch-all for SPA routes; API paths were answered above.
  app.use((req, res) => {
    res.sendFile(path.join(buildPath, 'index.html'));
  });
} else {
  // Dev health check
  app.get('/', (req, res) => {
    res.json({ status: 'LivePoll server is running' });
  });
}

// Malformed JSON and other middleware errors become clean JSON responses.
app.use((err, req, res, next) => {
  if (res.headersSent) return next(err);
  const status = err.status || 500;
  res.status(status).json({ message: status < 500 ? 'Bad request' : 'Server error' });
});

// At most 30 vote/join events per minute per connection.
const socketLimit = createLimiter({ windowMs: 60 * 1000, max: 30 });

// Socket.io events
io.on('connection', (socket) => {
  // Join a poll room
  socket.on('joinPoll', (pollId) => {
    if (!isPollId(pollId) || !socketLimit.allow(socket.id)) return;
    socket.join(pollId);
  });

  socket.on('leavePoll', (pollId) => {
    if (isPollId(pollId)) socket.leave(pollId);
  });

  // Handle vote submission via socket; the optional ack tells the client what happened.
  socket.on('submitVote', async (payload, ack) => {
    const reply = typeof ack === 'function' ? ack : () => {};
    try {
      if (!payload || typeof payload !== 'object') return reply({ ok: false, message: 'Invalid vote' });
      if (!socketLimit.allow(socket.id)) return reply({ ok: false, message: 'Too many votes, slow down' });

      const { pollId, optionIndex, voterId } = payload;
      const result = await castVote(pollId, optionIndex, voterId);
      if (!result.poll) return reply({ ok: false, status: result.status, message: result.message });

      // Broadcast updated poll to all clients in the room
      io.to(pollId).emit('pollUpdated', result.poll);
      reply({ ok: true, poll: result.poll });
    } catch (err) {
      console.error('Vote error:', err.message);
      reply({ ok: false, message: 'Could not record your vote' });
    }
  });
});

const PORT = process.env.PORT || 5000;
httpServer.listen(PORT, () => {
  console.log(`LivePoll server running on http://localhost:${PORT}`);
});
