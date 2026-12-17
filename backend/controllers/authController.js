import { User } from '../models/User.js';
import { assertDatabaseIsolation, isDbConnected } from '../config/db.js';
import {
  hashPassword,
  matchesWorkspaceAccessKey,
  signSessionToken,
  verifyPassword,
} from '../middleware/authMiddleware.js';
import { AppError } from '../middleware/errorMiddleware.js';
import { recordAuditEvent } from '../utils/auditLogger.js';

export const registerUser = async (req, res, next) => {
  try {
    if (!isDbConnected()) {
      throw new AppError('Authentication service is temporarily unavailable.', 503);
    }
    assertDatabaseIsolation();

    const name = typeof req.body?.name === 'string' ? req.body.name.trim() : '';
    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!name || name.length < 2) {
      throw new AppError('Please provide your full name (at least 2 characters).', 400);
    }
    if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      throw new AppError('Please provide a valid email address.', 400);
    }
    if (!password || password.length < 8) {
      throw new AppError('Password must be at least 8 characters long.', 400);
    }

    const existing = await User.findOne({ email }).lean();
    if (existing) {
      throw new AppError('An account with this email already exists.', 409);
    }

    const user = await User.create({
      name,
      email,
      passwordHash: hashPassword(password),
      role: 'user',
    });

    const token = signSessionToken({
      id: String(user._id),
      email: user.email,
      name: user.name,
      role: user.role,
    });

    await recordAuditEvent({
      ownerId: String(user._id),
      action: 'user_registered',
      details: { email: user.email },
      ipAddress: req.ip,
    });

    return res.status(201).json({
      success: true,
      token,
      user: {
        id: String(user._id),
        name: user.name,
        email: user.email,
        role: user.role,
        preferences: user.preferences,
      },
    });
  } catch (error) {
    return next(error);
  }
};

export const loginUser = async (req, res, next) => {
  try {
    if (!isDbConnected()) {
      throw new AppError('Authentication service is temporarily unavailable.', 503);
    }

    const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
    const password = typeof req.body?.password === 'string' ? req.body.password : '';

    if (!email || !password) {
      throw new AppError('Email and password are required.', 400);
    }

    const user = await User.findOne({ email });
    if (!user || !verifyPassword(password, user.passwordHash)) {
      throw new AppError('Invalid email or password.', 401);
    }

    const token = signSessionToken({
      id: String(user._id),
      email: user.email,
      name: user.name,
      role: user.role,
    });

    await recordAuditEvent({
      ownerId: String(user._id),
      action: 'user_login',
      details: { email: user.email },
      ipAddress: req.ip,
    });

    return res.status(200).json({
      success: true,
      token,
      user: {
        id: String(user._id),
        name: user.name,
        email: user.email,
        role: user.role,
        preferences: user.preferences,
      },
    });
  } catch (error) {
    return next(error);
  }
};

export const verifyAccess = async (req, res, next) => {
  try {
    // Handles both signed tokens (already verified by requireAuth) and workspace key
    const authHeader = req.headers.authorization || '';
    const token = authHeader.replace(/^Bearer\s+/i, '').trim();

    if (req.user?.authType === 'session' && req.user.id !== 'workspace-admin') {
      const dbUser = await User.findById(req.user.id).select('-passwordHash').lean();
      return res.json({
        success: true,
        authenticated: true,
        user: dbUser
          ? {
              id: String(dbUser._id),
              name: dbUser.name,
              email: dbUser.email,
              role: dbUser.role,
              preferences: dbUser.preferences,
            }
          : req.user,
      });
    }

    if (matchesWorkspaceAccessKey(token)) {
      const sessionToken = signSessionToken({
        id: 'workspace-admin',
        email: 'workspace@ragshield.local',
        name: 'Workspace Administrator',
        role: 'admin',
      });
      return res.json({
        success: true,
        authenticated: true,
        token: sessionToken,
        user: {
          id: 'workspace-admin',
          name: 'Workspace Administrator',
          email: 'workspace@ragshield.local',
          role: 'admin',
          preferences: {
            preferredLanguage: 'auto',
            allowExternalSourceDiscovery: false,
            includeUnverifiedByDefault: false,
            includeSuspiciousByDefault: false,
            autoClearHistoryOnLogout: false,
          },
        },
      });
    }

    return res.json({
      success: true,
      authenticated: true,
      user: req.user,
    });
  } catch (error) {
    return next(error);
  }
};

export const getCurrentProfile = async (req, res, next) => {
  try {
    if (req.user.id === 'workspace-admin') {
      return res.json({
        success: true,
        user: {
          id: 'workspace-admin',
          name: 'Workspace Administrator',
          email: 'workspace@ragshield.local',
          role: 'admin',
          preferences: {
            preferredLanguage: 'auto',
            allowExternalSourceDiscovery: false,
            includeUnverifiedByDefault: false,
            includeSuspiciousByDefault: false,
            autoClearHistoryOnLogout: false,
          },
        },
      });
    }

    const user = await User.findById(req.user.id).select('-passwordHash').lean();
    if (!user) {
      throw new AppError('User profile not found.', 404);
    }

    return res.json({
      success: true,
      user: {
        id: String(user._id),
        name: user.name,
        email: user.email,
        role: user.role,
        preferences: user.preferences,
      },
    });
  } catch (error) {
    return next(error);
  }
};

export const updatePreferences = async (req, res, next) => {
  try {
    const allowedLanguages = new Set(['auto', 'en', 'ta', 'hi', 'te', 'ml', 'kn']);
    const updates = {};
    const body = req.body || {};

    if (typeof body.preferredLanguage === 'string' && allowedLanguages.has(body.preferredLanguage)) {
      updates['preferences.preferredLanguage'] = body.preferredLanguage;
    }
    if (typeof body.allowExternalSourceDiscovery === 'boolean') {
      updates['preferences.allowExternalSourceDiscovery'] = body.allowExternalSourceDiscovery;
    }
    if (typeof body.includeUnverifiedByDefault === 'boolean') {
      updates['preferences.includeUnverifiedByDefault'] = body.includeUnverifiedByDefault;
    }
    if (typeof body.includeSuspiciousByDefault === 'boolean') {
      updates['preferences.includeSuspiciousByDefault'] = body.includeSuspiciousByDefault;
    }
    if (typeof body.autoClearHistoryOnLogout === 'boolean') {
      updates['preferences.autoClearHistoryOnLogout'] = body.autoClearHistoryOnLogout;
    }

    if (req.user.id === 'workspace-admin') {
      return res.json({
        success: true,
        preferences: {
          preferredLanguage: body.preferredLanguage || 'auto',
          allowExternalSourceDiscovery: Boolean(body.allowExternalSourceDiscovery),
          includeUnverifiedByDefault: Boolean(body.includeUnverifiedByDefault),
          includeSuspiciousByDefault: Boolean(body.includeSuspiciousByDefault),
          autoClearHistoryOnLogout: Boolean(body.autoClearHistoryOnLogout),
        },
      });
    }

    assertDatabaseIsolation();
    const updated = await User.findByIdAndUpdate(
      req.user.id,
      { $set: updates },
      { new: true }
    )
      .select('-passwordHash')
      .lean();

    if (!updated) {
      throw new AppError('User account not found.', 404);
    }

    return res.json({
      success: true,
      preferences: updated.preferences,
    });
  } catch (error) {
    return next(error);
  }
};
