import { createHash, createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { logger } from '../utils/logger.js';

const FALLBACK_DEV_SECRET = randomBytes(32).toString('hex');

const getSigningSecret = () => {
  const configured =
    process.env.AUTH_SECRET?.trim() ||
    process.env.WORKSPACE_ACCESS_KEY?.trim();
  if (configured && configured.length >= 16) {
    return configured;
  }
  if (process.env.NODE_ENV === 'production') {
    logger.error('AUTH_SECRET or WORKSPACE_ACCESS_KEY must be configured in production.');
  }
  return FALLBACK_DEV_SECRET;
};

export const hashPassword = (password) => {
  const salt = randomBytes(16).toString('hex');
  const derived = scryptSync(password, salt, 64).toString('hex');
  return `${salt}:${derived}`;
};

export const verifyPassword = (password, storedHash) => {
  if (!storedHash || !storedHash.includes(':')) return false;
  const [salt, keyHex] = storedHash.split(':');
  const keyBuf = Buffer.from(keyHex, 'hex');
  const derivedBuf = scryptSync(password, salt, 64);
  if (keyBuf.length !== derivedBuf.length) return false;
  return timingSafeEqual(keyBuf, derivedBuf);
};

export const signSessionToken = (payload, ttlSeconds = 60 * 60 * 24 * 7) => {
  const header = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'RAGSHIELD' })).toString('base64url');
  const body = Buffer.from(
    JSON.stringify({
      ...payload,
      iat: Math.floor(Date.now() / 1000),
      exp: Math.floor(Date.now() / 1000) + ttlSeconds,
    })
  ).toString('base64url');
  const signature = createHmac('sha256', getSigningSecret())
    .update(`${header}.${body}`)
    .digest('base64url');
  return `${header}.${body}.${signature}`;
};

export const verifySessionToken = (token) => {
  if (!token || typeof token !== 'string') return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, sig] = parts;
  const expectedSig = createHmac('sha256', getSigningSecret())
    .update(`${header}.${body}`)
    .digest('base64url');

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expectedSig);
  if (sigBuf.length !== expBuf.length || !timingSafeEqual(sigBuf, expBuf)) {
    return null;
  }

  try {
    const decoded = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
    if (!decoded.exp || decoded.exp < Math.floor(Date.now() / 1000)) {
      return null;
    }
    return decoded;
  } catch {
    return null;
  }
};

export const matchesWorkspaceAccessKey = (providedKey) => {
  const configuredKey = process.env.WORKSPACE_ACCESS_KEY?.trim();
  if (!configuredKey || configuredKey.length < 32 || !providedKey) {
    return false;
  }
  const hash = (v) => createHash('sha256').update(v).digest();
  return timingSafeEqual(hash(providedKey), hash(configuredKey));
};

export const requireAuth = (req, res, next) => {
  const authorization = req.headers.authorization || '';
  const match = authorization.match(/^Bearer ([^\s]+)$/i);

  if (!match) {
    return res.status(401).json({
      success: false,
      error: 'Authentication required. Please sign in to continue.',
    });
  }

  const token = match[1];

  // 1. Check signed user session token
  const session = verifySessionToken(token);
  if (session?.id) {
    req.user = {
      id: String(session.id),
      email: session.email || '',
      name: session.name || 'User',
      role: session.role || 'user',
      authType: 'session',
    };
    return next();
  }

  // 2. Check legacy WORKSPACE_ACCESS_KEY compatibility
  if (matchesWorkspaceAccessKey(token)) {
    req.user = {
      id: 'workspace-admin',
      email: 'workspace@ragshield.local',
      name: 'Workspace Administrator',
      role: 'admin',
      authType: 'workspace_key',
    };
    return next();
  }

  return res.status(401).json({
    success: false,
    error: 'Invalid or expired session. Please sign in again.',
  });
};
