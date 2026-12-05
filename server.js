require('dotenv').config();
const http = require('http');
const express = require('express');
const { Server } = require('socket.io');
const cors = require('cors');
const helmet = require('helmet');
const morgan = require('morgan');
const logger = require('./src/config/logger');

const connectDB = require('./src/config/db');
const { initRedis } = require('./src/config/redis');
const { initSocketHandler, getConnectedDevices } = require('./src/websocket/socketHandler');
const { notFoundHandler, errorHandler } = require('./src/middlewares/errorHandler');

// Route imports
const deviceRoutes = require('./src/routes/deviceRoutes');
const configRoutes = require('./src/routes/configRoutes');
const sessionRoutes = require('./src/routes/sessionRoutes');
const commandRoutes = require('./src/routes/commandRoutes');
const analyticsRoutes = require('./src/routes/analyticsRoutes');
const evaluationRoutes = require('./src/routes/evaluationRoutes');
const preferenceRoutes = require('./src/routes/preferenceRoutes');
const userRoutes = require('./src/routes/userRoutes');
const sessionController = require('./src/controllers/sessionController');
const { requireDeviceOrAdminAuth } = require('./src/middlewares/authMiddleware');

const app = express();
const server = http.createServer(app);

// Initialize Socket.io
const io = new Server(server, {
  cors: {
    origin: process.env.CORS_ORIGIN || '*',
    methods: ['GET', 'POST', 'PUT', 'DELETE'],
    credentials: true
  },
  pingTimeout: 30000,
  pingInterval: 10000
});

// Middleware stack
app.use(helmet({
  contentSecurityPolicy: false
}));
app.use(cors({
  origin: process.env.CORS_ORIGIN || '*',
  credentials: true
}));
app.use(express.json({ limit: '10mb' }));
app.use(express.urlencoded({ extended: true, limit: '10mb' }));

if (process.env.NODE_ENV !== 'test') {
  app.use(morgan(process.env.NODE_ENV === 'production' ? 'combined' : 'dev'));
}

// Favicon handlers (instant 204 response)
app.get(['/favicon.ico', '/favicon.png'], (req, res) => res.status(204).end());

// Root welcome route
app.get(['/', '/api'], (req, res) => {
  res.status(200).json({
    success: true,
    message: 'HingeBot Backend API is online and running',
    version: '1.0.0',
    documentation: '/api/v1',
    health: '/health'
  });
});

// Health check endpoint
const getHealthStatus = () => {
  const mongoose = require('mongoose');
  const dbStatusMap = { 0: 'DISCONNECTED', 1: 'CONNECTED', 2: 'CONNECTING', 3: 'DISCONNECTING' };
  return {
    status: 'UP',
    database: dbStatusMap[mongoose.connection.readyState] || 'UNKNOWN',
    uptime: process.uptime(),
    timestamp: new Date().toISOString(),
    environment: process.env.NODE_ENV || 'development',
    isServerless: Boolean(process.env.VERCEL),
    connectedDevices: getConnectedDevices()
  };
};

app.get(['/health', '/api/health', '/api/v1/health', '/v1/health'], (req, res) => res.status(200).json(getHealthStatus()));

// Lazy DB Connection Middleware for all API calls
app.use(['/api', '/v1'], async (req, res, next) => {
  try {
    await connectDB();
    initRedis();
  } catch (err) {
    logger.error('API request database initialization failed', {
      method: req.method,
      path: req.path,
      error: err
    });
  }
  next();
});

// Mount API routes with both /api/v1 and /v1 prefixes for universal compatibility
app.use(['/api/v1/users', '/v1/users'], userRoutes);
app.use(['/api/v1/devices', '/v1/devices'], deviceRoutes);
app.use(['/api/v1/config', '/v1/config'], configRoutes);
app.use(['/api/v1/sessions', '/v1/sessions'], sessionRoutes);
app.use(['/api/v1/commands', '/v1/commands'], commandRoutes);
app.use(['/api/v1/analytics', '/v1/analytics'], analyticsRoutes);
app.use(['/api/v1/analysis', '/v1/analysis'], evaluationRoutes);
app.use(['/api/v1/preferences', '/v1/preferences'], preferenceRoutes);

// Dedicated route matching Section 4 specification: POST /api/v1/events/batch
app.post(['/api/v1/events/batch', '/v1/events/batch'], requireDeviceOrAdminAuth, sessionController.recordBatchEvents);

// Error handling middleware
app.use(notFoundHandler);
app.use(errorHandler);

// Initialize WebSockets
initSocketHandler(io);

// Start server function for stateful/standalone environments (Local, Docker, VPS)
const PORT = process.env.PORT || 5000;

const startServer = async () => {
  await connectDB();
  initRedis();

  server.listen(PORT, () => {
    logger.info('Backend server listening', {
      port: PORT,
      environment: process.env.NODE_ENV || 'development',
      apiUrl: `http://localhost:${PORT}/api/v1`,
      healthUrl: `http://localhost:${PORT}/health`
    });
  });
};

// Only listen directly when not running in serverless (e.g., Vercel)
if (process.env.NODE_ENV !== 'test' && !process.env.VERCEL) {
  startServer();
}

// Graceful shutdown handling (for standalone process)
const handleShutdown = async (signal) => {
  logger.info('Graceful shutdown started', { signal });
  server.close(async () => {
    logger.info('HTTP server closed');
    const mongoose = require('mongoose');
    try {
      await mongoose.connection.close(false);
      logger.info('MongoDB connection closed');
      process.exit(0);
    } catch (error) {
      logger.error('MongoDB connection close failed', { error });
      process.exitCode = 1;
    }
  });
};

process.on('SIGINT', () => handleShutdown('SIGINT'));
process.on('SIGTERM', () => handleShutdown('SIGTERM'));

// Attach server and io to app for compatibility
app.server = server;
app.io = io;

// Export app as default for Vercel serverless runtime
module.exports = app;
