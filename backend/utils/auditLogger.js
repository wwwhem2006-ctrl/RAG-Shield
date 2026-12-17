import { AuditLog } from '../models/AuditLog.js';
import { isDatabaseIsolated } from '../config/db.js';
import { logger } from './logger.js';

export const recordAuditEvent = async ({
  ownerId,
  action,
  documentId = null,
  details = {},
  ipAddress = null,
}) => {
  try {
    if (!isDatabaseIsolated()) return;
    await AuditLog.create({
      ownerId: ownerId || 'system',
      action,
      documentId,
      details,
      ipAddress,
    });
  } catch (err) {
    logger.warn('Failed to write verification audit log', {
      action,
      error: err.message,
    });
  }
};
