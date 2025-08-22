const express = require('express');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const rateLimit = require('express-rate-limit');
const { createServer } = require('http');
const { Server } = require('socket.io');
require('dotenv').config();

const logger = require('./utils/logger');
const { connectDatabase } = require('./config/database');
const { connectRedis } = require('./config/redis');
const errorHandler = require('./middleware/errorHandler');
const notFoundHandler = require('./middleware/notFoundHandler');

// Import routes
const authRoutes = require('./routes/auth');
const reportsRoutes = require('./routes/reports');
const policeHireRoutes = require('./routes/policeHire');
const bailRoutes = require('./routes/bail');
const p3Routes = require('./routes/p3');
const obRoutes = require('./routes/ob');
const casesRoutes = require('./routes/cases');
const personnelRoutes = require('./routes/personnel');
const assetsRoutes = require('./routes/assets');
const surveillanceRoutes = require('./routes/surveillance');
const complaintsRoutes = require('./routes/complaints');
const analyticsRoutes = require('./routes/analytics');

const app = express();
const server = createServer(app);

// Socket.io setup for real-time communication
const io = new Server(server, {
  cors: {
    origin: process.env.ALLOWED_ORIGINS?.split(',') || ['http://localhost:3000'],
    methods: ['GET', 'POST']
  }
});

// Rate limiting
const limiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000, // 15 minutes
  max: parseInt(process.env.RATE_LIMIT_MAX_REQUESTS) || 100, // limit each IP to 100 requests per windowMs
  message: {
    error: 'Too many requests from this IP, please try again later.'
  },
  standardHeaders: true,
  legacyHeaders: false,
});

// Middleware
app.use(helmet());
app.use(cors({
  origin: process.env.ALLOWED_ORIGINS?.split(',') || ['http://localhost:3000'],
  credentials: true
}));
app.use(limiter);
app.use(morgan('combined', { stream: { write: message => logger.info(message.trim()) } }));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

// Health check endpoint
app.get('/health', (req, res) => {
  res.status(200).json({
    status: 'OK',
    timestamp: new Date().toISOString(),
    uptime: process.uptime(),
    environment: process.env.NODE_ENV
  });
});

// API routes
app.use(`/api/${process.env.API_VERSION || 'v1'}/auth`, authRoutes);
app.use(`/api/${process.env.API_VERSION || 'v1'}/reports`, reportsRoutes);
app.use(`/api/${process.env.API_VERSION || 'v1'}/police-hire`, policeHireRoutes);
app.use(`/api/${process.env.API_VERSION || 'v1'}/bail`, bailRoutes);
app.use(`/api/${process.env.API_VERSION || 'v1'}/p3`, p3Routes);
app.use(`/api/${process.env.API_VERSION || 'v1'}/ob`, obRoutes);
app.use(`/api/${process.env.API_VERSION || 'v1'}/cases`, casesRoutes);
app.use(`/api/${process.env.API_VERSION || 'v1'}/personnel`, personnelRoutes);
app.use(`/api/${process.env.API_VERSION || 'v1'}/assets`, assetsRoutes);
app.use(`/api/${process.env.API_VERSION || 'v1'}/surveillance`, surveillanceRoutes);
app.use(`/api/${process.env.API_VERSION || 'v1'}/complaints`, complaintsRoutes);
app.use(`/api/${process.env.API_VERSION || 'v1'}/analytics`, analyticsRoutes);

// Socket.io connection handling
io.on('connection', (socket) => {
  logger.info(`Client connected: ${socket.id}`);
  
  // Join room based on user role/station
  socket.on('join-room', (room) => {
    socket.join(room);
    logger.info(`Client ${socket.id} joined room: ${room}`);
  });
  
  // Handle real-time updates
  socket.on('case-update', (data) => {
    socket.broadcast.to(data.stationId).emit('case-updated', data);
  });
  
  socket.on('emergency-alert', (data) => {
    io.emit('emergency-broadcast', data);
  });
  
  socket.on('disconnect', () => {
    logger.info(`Client disconnected: ${socket.id}`);
  });
});

// Error handling middleware
app.use(notFoundHandler);
app.use(errorHandler);

// Global error handler for unhandled rejections
process.on('unhandledRejection', (err) => {
  logger.error('Unhandled Rejection:', err);
  process.exit(1);
});

process.on('uncaughtException', (err) => {
  logger.error('Uncaught Exception:', err);
  process.exit(1);
});

const PORT = process.env.PORT || 3000;

async function startServer() {
  try {
    // Connect to databases
    await connectDatabase();
    await connectRedis();
    
    logger.info('Database connections established');
    
    server.listen(PORT, () => {
      logger.info(`🚀 Safeguard Backend Server running on port ${PORT}`);
      logger.info(`📊 Health check: http://localhost:${PORT}/health`);
      logger.info(`🔌 Socket.io server ready for real-time communication`);
    });
  } catch (error) {
    logger.error('Failed to start server:', error);
    process.exit(1);
  }
}

startServer();

module.exports = { app, server, io };
