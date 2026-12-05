const mongoose = require('mongoose');
const logger = require('./logger');

let cachedConnection = null;
let listenersRegistered = false;

const connectDB = async () => {
  // If already connected, reuse existing connection (crucial for Vercel/serverless environments)
  if (mongoose.connection.readyState === 1) {
    logger.debug('Reusing active MongoDB connection');
    return mongoose.connection;
  }

  if (cachedConnection) {
    logger.debug('Reusing pending MongoDB connection');
    return cachedConnection;
  }

  let mongoURI = process.env.MONGODB_URI || 'mongodb://localhost:27017/hingebot';

  // Defensive cleanup: remove accidental duplicate slashes after protocol
  mongoURI = mongoURI.replace(/([^:])\/{2,}/g, '$1/');

  try {
    cachedConnection = await mongoose.connect(mongoURI, {
      autoIndex: false, // Avoid blocking cold starts with background index creation
      serverSelectionTimeoutMS: 5000,
      socketTimeoutMS: 30000,
      maxPoolSize: 10,
    });

    logger.info('MongoDB connected', { database: cachedConnection.connection.name });

    // Seed default super admin user on initial DB connection
    try {
      const { seedAdminUser } = require('../controllers/userController');
      await seedAdminUser();
    } catch (seedErr) {
      logger.warn('Admin seed check failed', { error: seedErr });
    }

    if (!listenersRegistered) {
      listenersRegistered = true;
      mongoose.connection.on('error', (err) => {
        logger.error('MongoDB connection error', { error: err });
      });

      mongoose.connection.on('disconnected', () => {
        logger.warn('MongoDB disconnected; reconnect will be attempted');
        cachedConnection = null;
      });

      mongoose.connection.on('reconnected', () => {
        logger.info('MongoDB reconnected');
      });
    }

    return cachedConnection;
  } catch (error) {
    cachedConnection = null;
    logger.error('Initial MongoDB connection failed', { error });
    if (process.env.NODE_ENV === 'production' && !process.env.VERCEL) {
      process.exit(1);
    }
    throw error;
  }
};

module.exports = connectDB;
