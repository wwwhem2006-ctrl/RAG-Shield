import mongoose from 'mongoose';
import { logger } from '../utils/logger.js';

const STATE_LABELS = {
  0: 'disconnected',
  1: 'connected',
  2: 'connecting',
  3: 'disconnecting',
};

const FORBIDDEN_LEGACY_DBS = new Set(['nexorix', 'nexorix_prod', 'test']);
const TARGET_DB_NAME = process.env.MONGODB_DB_NAME?.trim() || 'rag_shield';

let lastConnectionError = null;
let listenersRegistered = false;

const registerConnectionListeners = () => {
  if (listenersRegistered) return;
  listenersRegistered = true;

  mongoose.connection.on('connected', () => {
    lastConnectionError = null;
    logger.info('MongoDB Atlas connected', {
      database: mongoose.connection.db?.databaseName || TARGET_DB_NAME,
    });
  });

  mongoose.connection.on('error', (err) => {
    lastConnectionError = err.message;
    logger.error('MongoDB connection error', { error: err.message });
  });

  mongoose.connection.on('disconnected', () => {
    logger.warn('MongoDB disconnected');
  });
};

export const getTargetDatabaseName = () => TARGET_DB_NAME;

export const isDatabaseIsolated = () => {
  if (mongoose.connection.readyState !== 1) return false;
  const activeName = mongoose.connection.db?.databaseName || mongoose.connection.name;
  if (!activeName) return false;
  if (FORBIDDEN_LEGACY_DBS.has(activeName.toLowerCase())) return false;
  return activeName === TARGET_DB_NAME;
};

/**
 * Verifies database isolation before any write operation so RAG Shield
 * can never accidentally write to the legacy Nexorix AI Engine database.
 */
export const assertDatabaseIsolation = () => {
  if (FORBIDDEN_LEGACY_DBS.has(TARGET_DB_NAME.toLowerCase())) {
    throw new Error(
      `Refusing operation: MONGODB_DB_NAME="${TARGET_DB_NAME}" conflicts with protected legacy databases.`
    );
  }
  if (mongoose.connection.readyState !== 1) {
    throw new Error('Database service is currently unavailable.');
  }
  const activeName = mongoose.connection.db?.databaseName || mongoose.connection.name;
  if (activeName !== TARGET_DB_NAME || FORBIDDEN_LEGACY_DBS.has(String(activeName).toLowerCase())) {
    throw new Error(
      `Database isolation check failed: active="${activeName}", expected="${TARGET_DB_NAME}".`
    );
  }
  return activeName;
};

export const connectDB = async () => {
  registerConnectionListeners();

  if (FORBIDDEN_LEGACY_DBS.has(TARGET_DB_NAME.toLowerCase())) {
    lastConnectionError = `Invalid MONGODB_DB_NAME "${TARGET_DB_NAME}". Must be isolated (e.g. rag_shield).`;
    logger.error(lastConnectionError);
    return { connected: false, error: lastConnectionError };
  }

  const uri = process.env.MONGODB_URI?.trim();
  if (!uri) {
    lastConnectionError = 'MONGODB_URI is not configured in backend/.env';
    logger.warn(lastConnectionError);
    return { connected: false, error: lastConnectionError };
  }

  try {
    await mongoose.connect(uri, {
      dbName: TARGET_DB_NAME,
      serverSelectionTimeoutMS: 8000,
    });
    assertDatabaseIsolation();
    lastConnectionError = null;
    return {
      connected: true,
      database: TARGET_DB_NAME,
      isolated: true,
      error: null,
    };
  } catch (error) {
    lastConnectionError = error.message;
    logger.error('Failed to connect to isolated MongoDB Atlas database', {
      error: error.message,
      targetDatabase: TARGET_DB_NAME,
    });
    return { connected: false, error: error.message };
  }
};

export const getDbStatus = () => {
  const readyState = mongoose.connection.readyState;
  return {
    connected: readyState === 1,
    isolated: isDatabaseIsolated(),
    databaseName: mongoose.connection.db?.databaseName || TARGET_DB_NAME,
    readyState,
    stateLabel: STATE_LABELS[readyState] || 'unknown',
    configured: Boolean(process.env.MONGODB_URI?.trim()),
    lastError: lastConnectionError,
  };
};

export const isDbConnected = () => mongoose.connection.readyState === 1 && isDatabaseIsolated();

export const requireDatabase = (_req, res, next) => {
  if (isDbConnected()) {
    return next();
  }

  return res.status(503).json({
    success: false,
    error: 'Document storage service is temporarily unavailable. Please try again shortly.',
  });
};
