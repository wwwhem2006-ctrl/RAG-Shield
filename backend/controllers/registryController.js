import mongoose from 'mongoose';
import { TrustedReference } from '../models/TrustedReference.js';
import { assertDatabaseIsolation } from '../config/db.js';
import { AppError } from '../middleware/errorMiddleware.js';
import { inspectAndExtractDocument } from '../verification/pdfInspector.js';
import { normalizeString } from '../verification/sourceDiscovery.js';
import { validateSafeExternalUrl } from '../utils/ssrfGuard.js';
import { recordAuditEvent } from '../utils/auditLogger.js';

export const listTrustedReferences = async (_req, res, next) => {
  try {
    const references = await TrustedReference.find({ isEvaluation: { $ne: true } })
      .sort({ verificationDate: -1 })
      .select('-extractedText -pages')
      .lean();

    return res.status(200).json({
      success: true,
      references,
    });
  } catch (error) {
    return next(error);
  }
};

export const registerTrustedReference = async (req, res, next) => {
  try {
    assertDatabaseIsolation();

    const officialSourceUrl = typeof req.body?.officialSourceUrl === 'string'
      ? req.body.officialSourceUrl.trim()
      : '';
    const publisher = typeof req.body?.publisher === 'string'
      ? req.body.publisher.trim()
      : '';
    const titleInput = typeof req.body?.title === 'string'
      ? req.body.title.trim()
      : '';
    const version = typeof req.body?.version === 'string' && req.body.version.trim()
      ? req.body.version.trim()
      : '1.0';
    const documentCode = typeof req.body?.documentCode === 'string'
      ? req.body.documentCode.trim()
      : '';
    const publicationDate = typeof req.body?.publicationDate === 'string'
      ? req.body.publicationDate.trim()
      : '';
    const authenticationMethod =
      req.body?.authenticationMethod || 'authorized_registry_import';

    if (!officialSourceUrl) {
      throw new AppError('An official source URL is required to register an authenticated reference.', 400);
    }

    await validateSafeExternalUrl(officialSourceUrl);

    if (!publisher) {
      throw new AppError('Official publisher name is required.', 400);
    }

    let extracted = null;
    if (req.file) {
      extracted = await inspectAndExtractDocument({
        buffer: req.file.buffer,
        originalName: req.file.originalname,
      });
    }

    const sha256Fingerprint =
      extracted?.sha256Fingerprint ||
      (typeof req.body?.sha256Fingerprint === 'string' ? req.body.sha256Fingerprint.trim().toLowerCase() : '');

    if (!sha256Fingerprint || !/^[a-f0-9]{64}$/i.test(sha256Fingerprint)) {
      throw new AppError(
        'Provide either an authentic PDF file or a valid 64-character SHA-256 fingerprint.',
        400
      );
    }

    const finalTitle =
      titleInput ||
      extracted?.extractedMetadata?.title ||
      req.file?.originalname?.replace(/\.[^.]+$/, '') ||
      'Authenticated Reference Document';

    const reference = await TrustedReference.create({
      title: finalTitle,
      normalizedTitle: normalizeString(finalTitle),
      publisher,
      normalizedPublisher: normalizeString(publisher),
      officialSourceUrl,
      sha256Fingerprint,
      version: version || extracted?.extractedMetadata?.version || '1.0',
      documentCode: documentCode || extracted?.extractedMetadata?.documentCode || '',
      publicationDate: publicationDate || extracted?.extractedMetadata?.publicationDate || '',
      verificationDate: new Date(),
      authenticationMethod,
      extractedText: extracted?.text || '',
      pages: extracted?.pages?.map((p) => ({ pageNumber: p.pageNumber, text: p.text })) || [],
      createdByOwnerId: req.user?.id || 'workspace-admin',
      isEvaluation: false,
    });

    await recordAuditEvent({
      ownerId: req.user?.id || 'workspace-admin',
      action: 'trusted_reference_registered',
      details: {
        referenceId: String(reference._id),
        title: reference.title,
        publisher: reference.publisher,
        officialSourceUrl: reference.officialSourceUrl,
      },
      ipAddress: req.ip,
    });

    const responseObj = reference.toObject();
    delete responseObj.extractedText;
    delete responseObj.pages;

    return res.status(201).json({
      success: true,
      message: `Registered "${reference.title}" in the Trusted Document Registry.`,
      reference: responseObj,
    });
  } catch (error) {
    return next(error);
  }
};

export const deleteTrustedReference = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid reference ID.', 400);
    }
    assertDatabaseIsolation();

    const deleted = await TrustedReference.findOneAndDelete({
      _id: id,
      isEvaluation: { $ne: true },
    });
    if (!deleted) {
      throw new AppError('Trusted reference not found.', 404);
    }

    return res.status(200).json({
      success: true,
      message: `Removed "${deleted.title}" from the Trusted Registry.`,
    });
  } catch (error) {
    return next(error);
  }
};
