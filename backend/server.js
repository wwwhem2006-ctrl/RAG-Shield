import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { createHash, timingSafeEqual } from 'node:crypto';

import { connectDB } from './config/db.js';
import { domainConfig } from './config/domain.js';
import { syncAgentTemplatesToDb } from './agents/agentTemplates.js';
import { errorHandler, notFoundHandler } from './middleware/errorMiddleware.js';
import { logger } from './utils/logger.js';

import dashboardRoutes from './routes/dashboardRoutes.js';
import documentRoutes from './routes/documentRoutes.js';
import chatRoutes from './routes/chatRoutes.js';
import agentRoutes from './routes/agentRoutes.js';
import taskRoutes from './routes/taskRoutes.js';

const app = express();

const PORT = Number.parseInt(process.env.PORT, 10) || 5000;

const FRONTEND_URL =
  process.env.FRONTEND_URL || 'http://localhost:5173';

const WORKSPACE_ACCESS_KEY =
  process.env.WORKSPACE_ACCESS_KEY?.trim();

// Validate workspace access key
if (!WORKSPACE_ACCESS_KEY || WORKSPACE_ACCESS_KEY.length < 32) {
  logger.error(
    'WORKSPACE_ACCESS_KEY must contain at least 32 characters.'
  );
  process.exit(1);
}

// Render reverse proxy configuration
if (process.env.RENDER === 'true') {
  app.set('trust proxy', 1);
}

// Security middleware
app.use(helmet());

// CORS configuration
app.use(
  cors({
    origin: (origin, callback) => {
      const allowed = [
        FRONTEND_URL,
        'http://localhost:5173',
        'http://127.0.0.1:5173',
      ];

      if (!origin || allowed.includes(origin)) {
        return callback(null, true);
      }

      return callback(
        new Error(`CORS origin blocked: ${origin}`)
      );
    },
    credentials: true,
  })
);

// Request body parsing
app.use(express.json({ limit: '1mb' }));

app.use(
  express.urlencoded({
    extended: true,
    limit: '1mb',
  })
);

// General API rate limiter
const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 120,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error:
      'Too many API requests. Please wait a minute and try again.',
  },
});

// Login rate limiter
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error:
      'Too many login attempts. Please try again later.',
  },
});

app.use('/api', apiLimiter);

// Secure access key comparison
const hashKey = (value) =>
  createHash('sha256').update(value).digest();

const expectedKeyHash = hashKey(WORKSPACE_ACCESS_KEY);

// Authentication middleware
const requireAuth = (req, res, next) => {
  const authorization = req.headers.authorization || '';

  const match = authorization.match(/^Bearer ([^\s]+)$/i);

  if (!match) {
    return res.status(401).json({
      success: false,
      error: 'Workspace authentication required.',
    });
  }

  const providedKey = match[1];

  const validKey = timingSafeEqual(
    hashKey(providedKey),
    expectedKeyHash
  );

  if (!validKey) {
    return res.status(401).json({
      success: false,
      error: 'Invalid workspace access key.',
    });
  }

  next();
};

// Public root endpoint
app.get('/', (_req, res) => {
  res.json({
    success: true,
    name: domainConfig.appName,
    tagline: domainConfig.appTagline,
  });
});

// Authentication verification endpoint
app.post(
  '/api/auth/verify',
  authLimiter,
  requireAuth,
  (_req, res) => {
    res.json({
      success: true,
      authenticated: true,
      message: 'Workspace access granted.',
    });
  }
);

// Protect all remaining API routes
app.use('/api', requireAuth);

// Protected API routes
app.use('/api', dashboardRoutes);
app.use('/api/documents', documentRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/agents', agentRoutes);
app.use('/api/tasks', taskRoutes);

// Error handling
app.use(notFoundHandler);
app.use(errorHandler);

// Start backend server
const startServer = async () => {
  const dbResult = await connectDB();

  if (dbResult.connected) {
    await syncAgentTemplatesToDb();
  }

  app.listen(PORT, '0.0.0.0', () => {
    logger.info(
      `${domainConfig.appName} backend listening on port ${PORT}`
    );
  });
};

startServer();

export default app;