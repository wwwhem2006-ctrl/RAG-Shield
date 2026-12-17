import 'dotenv/config';
import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';

import { connectDB } from './config/db.js';
import { domainConfig } from './config/domain.js';
import { syncAgentTemplatesToDb } from './agents/agentTemplates.js';
import { requireAuth } from './middleware/authMiddleware.js';
import { errorHandler, notFoundHandler } from './middleware/errorMiddleware.js';
import { logger } from './utils/logger.js';

import authRoutes from './routes/authRoutes.js';
import dashboardRoutes from './routes/dashboardRoutes.js';
import documentRoutes from './routes/documentRoutes.js';
import registryRoutes from './routes/registryRoutes.js';
import evaluationRoutes from './routes/evaluationRoutes.js';
import chatRoutes from './routes/chatRoutes.js';
import agentRoutes from './routes/agentRoutes.js';
import taskRoutes from './routes/taskRoutes.js';

const app = express();
const PORT = Number.parseInt(process.env.PORT, 10) || 5000;
const FRONTEND_URL = process.env.FRONTEND_URL || 'http://localhost:5173';

if (process.env.RENDER === 'true') {
  app.set('trust proxy', 1);
}

app.use(
  helmet({
    frameguard: false, // Allows inline PDF preview inside same-origin/configured frontend iframe
    crossOriginResourcePolicy: { policy: 'cross-origin' },
  })
);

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
      return callback(new Error(`CORS origin blocked: ${origin}`));
    },
    credentials: true,
  })
);

app.use(express.json({ limit: '2mb' }));
app.use(express.urlencoded({ extended: true, limit: '2mb' }));

const apiLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: 150,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Too many requests. Please wait a moment and try again.',
  },
});

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    error: 'Too many authentication attempts. Please try again later.',
  },
});

app.use('/api', apiLimiter);

// Public root endpoint
app.get('/', (_req, res) => {
  res.json({
    success: true,
    name: domainConfig.appName,
    tagline: domainConfig.appTagline,
  });
});

// Authentication endpoints
app.use('/api/auth', authLimiter, authRoutes);

// Protect all remaining API routes
app.use('/api', requireAuth);

app.use('/api', dashboardRoutes);
app.use('/api/documents', documentRoutes);
app.use('/api/registry', registryRoutes);
app.use('/api/evaluation', evaluationRoutes);
app.use('/api/chat', chatRoutes);
app.use('/api/agents', agentRoutes);
app.use('/api/tasks', taskRoutes);

app.use(notFoundHandler);
app.use(errorHandler);

const startServer = async () => {
  const dbResult = await connectDB();
  if (dbResult.connected) {
    await syncAgentTemplatesToDb();
  }

  app.listen(PORT, '0.0.0.0', () => {
    logger.info(`${domainConfig.appName} backend listening on port ${PORT}`, {
      isolatedDb: dbResult.database || 'unconnected',
    });
  });
};

// Avoid auto-binding port when imported for automated tests
if (process.env.RAG_SHIELD_NO_LISTEN !== 'true') {
  startServer();
}

export default app;
