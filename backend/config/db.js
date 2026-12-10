import mongoose from 'mongoose';
import { logger } from '../utils/logger.js';

const STATE_LABELS = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

let lastConnectionError = null;
let listenersRegistered = false;

const registerConnectionListeners = () => {
  if (listenersRegistered) return;
  listenersRegistered = true;

  mongoose.connection.on('connected', () => {
    lastConnectionError = null;
    logger.info('MongoDB Atlas connected');
  });

  mongoose.connection.on('error', (err) => {
    lastConnectionError = err.message;
    logger.error('MongoDB connection error', { error: err.message });
  });

  mongoose.connection.on('disconnected', () => {
    logger.warn('MongoDB disconnected');
  });
};

export const connectDB = async () => {
  registerConnectionListeners();
  const uri = process.env.MONGODB_URI?.trim();

  if (!uri) {
    lastConnectionError = 'MONGODB_URI is not configured in backend/.env';
    logger.warn(lastConnectionError);
    return { connected: false, error: lastConnectionError };
  }

  try {
    await mongoose.connect(uri, {
      serverSelectionTimeoutMS: 8000,
    });
    lastConnectionError = null;
    return { connected: true, error: null };
  } catch (error) {
    lastConnectionError = error.message;
    logger.error('Failed to connect to MongoDB Atlas', { error: error.message });
    return { connected: false, error: error.message };
  }
};

export const getDbStatus = () => {
  const readyState = mongoose.connection.readyState;
  return {
    connected: readyState === 1,
    readyState,
    stateLabel: STATE_LABELS[readyState] || 'unknown',
    configured: Boolean(process.env.MONGODB_URI?.trim()),
    lastError: lastConnectionError,
  };
};

export const isDbConnected = () => mongoose.connection.readyState === 1;

export const requireDatabase = (_req, res, next) => {
  if (isDbConnected()) {
    return next();
  }

  return res.status(503).json({
    success: false,
    error:
      'MongoDB Atlas is not connected. Configure a valid MONGODB_URI in backend/.env and ensure your IP is allowlisted in MongoDB Atlas.',
    database: getDbStatus(),
  });
};
