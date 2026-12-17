import fs from 'node:fs/promises';
import path from 'node:path';
import mongoose from 'mongoose';
import { DocumentModel } from '../models/Document.js';
import { VerificationReport } from '../models/VerificationReport.js';
import { assertDatabaseIsolation } from '../config/db.js';
import { getGeminiConfig } from '../config/gemini.js';
import { AppError } from '../middleware/errorMiddleware.js';
import { extractDocumentContent } from '../rag/documentLoader.js';
import { splitIntoChunks } from '../rag/textSplitter.js';
import { generateEmbeddingsBatch } from '../rag/embeddings.js';
import { deleteDocumentChunks, storeDocumentChunks } from '../rag/vectorStore.js';
import { verifyDocumentById } from '../verification/verificationService.js';
import { recordAuditEvent } from '../utils/auditLogger.js';
import { logger } from '../utils/logger.js';

const STORAGE_ROOT = path.resolve(process.cwd(), 'storage', 'pdfs');

const savePdfBinary = async (ownerId, filename, buffer) => {
  const safeOwner = String(ownerId).replace(/[^a-zA-Z0-9_-]/g, '_');
  const safeFile = path.basename(filename).replace(/[^a-zA-Z0-9._-]/g, '_');
  const ownerDir = path.join(STORAGE_ROOT, safeOwner);
  await fs.mkdir(ownerDir, { recursive: true });
  const fullPath = path.join(ownerDir, safeFile);
  await fs.writeFile(fullPath, buffer);
  return path.relative(STORAGE_ROOT, fullPath);
};

const removePdfBinary = async (relativePath) => {
  if (!relativePath) return;
  const resolved = path.resolve(STORAGE_ROOT, relativePath);
  if (!resolved.startsWith(STORAGE_ROOT)) return;
  await fs.unlink(resolved).catch(() => {});
};

const processAndIndexFile = async ({
  file,
  ownerId,
  replaceDoc = null,
  ipAddress = null,
}) => {
  assertDatabaseIsolation();

  const { apiKey, embeddingModel, embeddingDimension } = getGeminiConfig();
  const extracted = await extractDocumentContent({
    buffer: file.buffer,
    originalName: file.originalname,
  });

  // Duplicate SHA-256 detection per user (skipped when replacing a specific doc)
  if (!replaceDoc) {
    const duplicate = await DocumentModel.findOne({
      ownerId,
      sha256Fingerprint: extracted.sha256Fingerprint,
      isEvaluation: { $ne: true },
    })
      .select('_id originalName classification createdAt')
      .lean();

    if (duplicate) {
      return {
        status: 'duplicate',
        originalName: file.originalname,
        sha256Fingerprint: extracted.sha256Fingerprint,
        existingDocument: duplicate,
        message: `Duplicate file detected: "${file.originalname}" matches existing document "${duplicate.originalName}" (SHA-256: ${duplicate.sha256Fingerprint.slice(0, 12)}...).`,
      };
    }
  }

  const chunks = splitIntoChunks(extracted.pages);
  if (chunks.length === 0) {
    throw new AppError(`Document "${file.originalname}" produced zero text chunks after splitting.`, 400);
  }

  const storedFilename = `${Date.now()}-${Math.random().toString(36).slice(2, 7)}-${file.originalname.replace(/\s+/g, '_')}`;
  let storagePath = null;
  if (extracted.fileType === 'pdf') {
    storagePath = await savePdfBinary(ownerId, storedFilename, file.buffer);
  }

  let docRecord = replaceDoc;
  if (docRecord) {
    await deleteDocumentChunks(docRecord._id);
    await removePdfBinary(docRecord.storagePath);
    docRecord.filename = storedFilename;
    docRecord.originalName = file.originalname;
    docRecord.fileType = extracted.fileType;
    docRecord.mimeType = file.mimetype || 'application/pdf';
    docRecord.fileSize = file.size;
    docRecord.pageCount = extracted.pageCount;
    docRecord.sha256Fingerprint = extracted.sha256Fingerprint;
    docRecord.storagePath = storagePath;
    docRecord.isScanned = extracted.isScanned;
    docRecord.ocrStatus = extracted.ocrStatus;
    docRecord.status = 'processing';
    docRecord.classification = 'pending';
    docRecord.errorMessage = null;
    docRecord.previewText = extracted.text.slice(0, 1500);
    docRecord.extractedText = extracted.text.slice(0, 160000);
    docRecord.pages = extracted.pages.slice(0, 200);
    docRecord.extractedMetadata = extracted.extractedMetadata;
    docRecord.metadata = extracted.metadata;
    await docRecord.save();
  } else {
    docRecord = await DocumentModel.create({
      ownerId,
      filename: storedFilename,
      originalName: file.originalname,
      fileType: extracted.fileType,
      mimeType: file.mimetype || 'application/pdf',
      fileSize: file.size,
      pageCount: extracted.pageCount,
      chunkCount: 0,
      embeddingDimension,
      embeddingModel: apiKey ? embeddingModel : 'keyword-hybrid-fallback',
      sha256Fingerprint: extracted.sha256Fingerprint,
      storagePath,
      isScanned: extracted.isScanned,
      ocrStatus: extracted.ocrStatus,
      status: 'processing',
      classification: 'pending',
      previewText: extracted.text.slice(0, 1500),
      extractedText: extracted.text.slice(0, 160000),
      pages: extracted.pages.slice(0, 200),
      extractedMetadata: extracted.extractedMetadata,
      metadata: extracted.metadata,
      isEvaluation: false,
    });
  }

  let embeddings;
  let usedEmbeddingModel = embeddingModel;
  if (apiKey) {
    try {
      embeddings = await generateEmbeddingsBatch(
        chunks.map((c) => c.content),
        'RETRIEVAL_DOCUMENT'
      );
    } catch (err) {
      logger.warn('Gemini batch embedding failed; storing zero-vectors for keyword-hybrid fallback', {
        error: err.message,
      });
      usedEmbeddingModel = 'keyword-hybrid-fallback';
      embeddings = chunks.map(() => []);
    }
  } else {
    usedEmbeddingModel = 'keyword-hybrid-fallback';
    embeddings = chunks.map(() => []);
  }

  const storedCount = await storeDocumentChunks({
    ownerId,
    documentId: docRecord._id,
    documentName: docRecord.originalName,
    verificationStatus: 'pending',
    isEvaluation: false,
    chunks,
    embeddings,
    embeddingModel: usedEmbeddingModel,
    embeddingDimension,
  });

  docRecord.chunkCount = storedCount;
  docRecord.embeddingModel = usedEmbeddingModel;
  docRecord.status = 'indexed';
  await docRecord.save();

  await recordAuditEvent({
    ownerId,
    action: replaceDoc ? 'document_replaced' : 'document_uploaded',
    documentId: docRecord._id,
    details: {
      originalName: docRecord.originalName,
      pageCount: docRecord.pageCount,
      chunkCount: storedCount,
      sha256Fingerprint: docRecord.sha256Fingerprint,
    },
    ipAddress,
  });

  const docObj = docRecord.toObject();
  delete docObj.extractedText;
  delete docObj.pages;

  return {
    status: 'uploaded',
    document: docObj,
  };
};

export const uploadDocuments = async (req, res, next) => {
  try {
    const files = Array.isArray(req.files) && req.files.length > 0
      ? req.files
      : req.file
        ? [req.file]
        : [];

    if (files.length === 0) {
      throw new AppError('No PDF or TXT files provided for upload.', 400);
    }

    const ownerId = req.user?.id || 'workspace-admin';
    const autoVerify = req.body?.autoVerify === 'true' || req.body?.autoVerify === true;
    const allowExternalSearch =
      req.body?.allowExternalSearch === 'true' || req.body?.allowExternalSearch === true;

    const results = [];
    const uploadedDocs = [];
    const duplicates = [];
    const errors = [];

    for (const file of files) {
      try {
        const outcome = await processAndIndexFile({
          file,
          ownerId,
          ipAddress: req.ip,
        });

        if (outcome.status === 'duplicate') {
          duplicates.push(outcome);
          results.push(outcome);
        } else {
          let finalDoc = outcome.document;
          let report = null;
          if (autoVerify) {
            const verified = await verifyDocumentById({
              documentId: outcome.document._id,
              ownerId,
              allowExternalSearch,
              ipAddress: req.ip,
            });
            if (verified) {
              finalDoc = verified.document;
              delete finalDoc.extractedText;
              delete finalDoc.pages;
              report = verified.report;
            }
          }
          uploadedDocs.push(finalDoc);
          results.push({
            status: 'uploaded',
            document: finalDoc,
            report,
          });
        }
      } catch (err) {
        errors.push({
          originalName: file.originalname,
          error: err.message || 'Failed to process file.',
        });
        results.push({
          status: 'error',
          originalName: file.originalname,
          error: err.message || 'Failed to process file.',
        });
      }
    }

    const statusCode = uploadedDocs.length > 0 ? 201 : duplicates.length > 0 ? 200 : 400;

    return res.status(statusCode).json({
      success: uploadedDocs.length > 0 || duplicates.length > 0,
      message:
        uploadedDocs.length > 0
          ? `Processed ${uploadedDocs.length} document(s)${duplicates.length ? `, ${duplicates.length} duplicate(s) skipped` : ''}${errors.length ? `, ${errors.length} failed` : ''}.`
          : duplicates.length > 0
            ? `${duplicates.length} duplicate file(s) already exist in your workspace.`
            : errors[0]?.error || 'Failed to upload documents.',
      documents: uploadedDocs,
      duplicates,
      errors,
      results,
    });
  } catch (error) {
    return next(error);
  }
};

export const verifyDocumentsBatch = async (req, res, next) => {
  try {
    const ownerId = req.user?.id || 'workspace-admin';
    const rawIds = Array.isArray(req.body?.documentIds) ? req.body.documentIds : [];
    const allowExternalSearch = Boolean(req.body?.allowExternalSearch);

    const validIds = rawIds.filter((id) => mongoose.Types.ObjectId.isValid(id));
    if (validIds.length === 0) {
      throw new AppError('Select at least one valid document ID to verify.', 400);
    }

    const verifiedResults = [];
    for (const id of validIds) {
      const result = await verifyDocumentById({
        documentId: id,
        ownerId,
        allowExternalSearch,
        ipAddress: req.ip,
      });
      if (result) {
        const cleanDoc = { ...result.document };
        delete cleanDoc.extractedText;
        delete cleanDoc.pages;
        verifiedResults.push({
          document: cleanDoc,
          report: result.report,
        });
      }
    }

    const summary = {
      total: verifiedResults.length,
      verified: verifiedResults.filter((r) => r.report.classification === 'verified').length,
      unverified: verifiedResults.filter((r) => r.report.classification === 'unverified').length,
      suspicious: verifiedResults.filter((r) => r.report.classification === 'suspicious').length,
    };

    return res.status(200).json({
      success: true,
      summary,
      results: verifiedResults,
    });
  } catch (error) {
    return next(error);
  }
};

export const reverifyDocument = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid document ID.', 400);
    }

    const ownerId = req.user?.id || 'workspace-admin';
    const allowExternalSearch = Boolean(req.body?.allowExternalSearch);

    const result = await verifyDocumentById({
      documentId: id,
      ownerId,
      allowExternalSearch,
      ipAddress: req.ip,
    });

    if (!result) {
      throw new AppError('Document not found.', 404);
    }

    const cleanDoc = { ...result.document };
    delete cleanDoc.extractedText;
    delete cleanDoc.pages;

    return res.status(200).json({
      success: true,
      document: cleanDoc,
      report: result.report,
    });
  } catch (error) {
    return next(error);
  }
};

export const replaceDocument = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid document ID.', 400);
    }
    if (!req.file) {
      throw new AppError('Replacement file is required.', 400);
    }

    const ownerId = req.user?.id || 'workspace-admin';
    const existing = await DocumentModel.findOne({ _id: id, ownerId });
    if (!existing) {
      throw new AppError('Document not found.', 404);
    }

    const outcome = await processAndIndexFile({
      file: req.file,
      ownerId,
      replaceDoc: existing,
      ipAddress: req.ip,
    });

    const allowExternalSearch =
      req.body?.allowExternalSearch === 'true' || req.body?.allowExternalSearch === true;
    const verified = await verifyDocumentById({
      documentId: existing._id,
      ownerId,
      allowExternalSearch,
      ipAddress: req.ip,
    });

    const cleanDoc = { ...(verified?.document || outcome.document) };
    delete cleanDoc.extractedText;
    delete cleanDoc.pages;

    return res.status(200).json({
      success: true,
      message: `Replaced and re-verified "${cleanDoc.originalName}".`,
      document: cleanDoc,
      report: verified?.report || null,
    });
  } catch (error) {
    return next(error);
  }
};

export const listDocuments = async (req, res, next) => {
  try {
    const ownerId = req.user?.id || 'workspace-admin';
    const filter = {
      ownerId,
      isEvaluation: { $ne: true },
    };

    const classification = typeof req.query?.classification === 'string' ? req.query.classification.trim().toLowerCase() : '';
    if (classification && ['verified', 'unverified', 'suspicious', 'pending'].includes(classification)) {
      filter.classification = classification;
    }

    const q = typeof req.query?.q === 'string' ? req.query.q.trim() : '';
    if (q) {
      filter.originalName = { $regex: q.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), $options: 'i' };
    }

    const documents = await DocumentModel.find(filter)
      .sort({ createdAt: -1 })
      .select('-extractedText -pages')
      .lean();

    const summary = {
      total: documents.length,
      verified: documents.filter((d) => d.classification === 'verified').length,
      unverified: documents.filter((d) => d.classification === 'unverified').length,
      suspicious: documents.filter((d) => d.classification === 'suspicious').length,
      pending: documents.filter((d) => d.classification === 'pending').length,
    };

    return res.status(200).json({
      success: true,
      summary,
      documents,
    });
  } catch (error) {
    return next(error);
  }
};

export const getDocumentById = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid document ID.', 400);
    }

    const ownerId = req.user?.id || 'workspace-admin';
    const document = await DocumentModel.findOne({ _id: id, ownerId }).lean();
    if (!document) {
      throw new AppError('Document not found.', 404);
    }

    const report = await VerificationReport.findOne({ documentId: document._id, ownerId }).lean();

    return res.status(200).json({
      success: true,
      document,
      report: report || null,
    });
  } catch (error) {
    return next(error);
  }
};

export const getDocumentEvidence = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid document ID.', 400);
    }

    const ownerId = req.user?.id || 'workspace-admin';
    const document = await DocumentModel.findOne({ _id: id, ownerId })
      .select('-extractedText')
      .lean();
    if (!document) {
      throw new AppError('Document not found.', 404);
    }

    let report = await VerificationReport.findOne({ documentId: document._id, ownerId }).lean();
    if (!report) {
      const generated = await verifyDocumentById({
        documentId: document._id,
        ownerId,
        allowExternalSearch: false,
        ipAddress: req.ip,
      });
      report = generated?.report || null;
    }

    return res.status(200).json({
      success: true,
      document: {
        _id: document._id,
        originalName: document.originalName,
        fileType: document.fileType,
        fileSize: document.fileSize,
        pageCount: document.pageCount,
        sha256Fingerprint: document.sha256Fingerprint,
        classification: report?.classification || document.classification,
        extractedMetadata: document.extractedMetadata,
        isScanned: document.isScanned,
        ocrStatus: document.ocrStatus,
        createdAt: document.createdAt,
      },
      report,
    });
  } catch (error) {
    return next(error);
  }
};

export const streamDocumentPdf = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid document ID.', 400);
    }

    const ownerId = req.user?.id || 'workspace-admin';
    const document = await DocumentModel.findOne({ _id: id, ownerId })
      .select('originalName fileType storagePath')
      .lean();
    if (!document) {
      throw new AppError('Document not found.', 404);
    }
    if (document.fileType !== 'pdf' || !document.storagePath) {
      throw new AppError('Original PDF preview is unavailable for this document.', 404);
    }

    const resolved = path.resolve(STORAGE_ROOT, document.storagePath);
    if (!resolved.startsWith(STORAGE_ROOT)) {
      throw new AppError('Invalid storage path.', 403);
    }

    const pdfBytes = await fs.readFile(resolved).catch(() => null);
    if (!pdfBytes) {
      throw new AppError('Stored PDF binary could not be located.', 404);
    }

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader(
      'Content-Disposition',
      `inline; filename="${encodeURIComponent(document.originalName)}"`
    );
    return res.send(pdfBytes);
  } catch (error) {
    return next(error);
  }
};

export const deleteDocument = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid document ID.', 400);
    }

    assertDatabaseIsolation();
    const ownerId = req.user?.id || 'workspace-admin';
    const document = await DocumentModel.findOne({ _id: id, ownerId });
    if (!document) {
      throw new AppError('Document not found.', 404);
    }

    const deletedChunksCount = await deleteDocumentChunks(document._id);
    await VerificationReport.deleteOne({ documentId: document._id });
    await removePdfBinary(document.storagePath);
    await DocumentModel.deleteOne({ _id: document._id });

    await recordAuditEvent({
      ownerId,
      action: 'document_deleted',
      documentId: document._id,
      details: { originalName: document.originalName, deletedChunksCount },
      ipAddress: req.ip,
    });

    return res.status(200).json({
      success: true,
      message: `Deleted "${document.originalName}" and ${deletedChunksCount} indexed chunk(s).`,
      deletedDocumentId: String(document._id),
      deletedChunksCount,
    });
  } catch (error) {
    return next(error);
  }
};
