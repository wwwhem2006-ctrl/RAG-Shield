import { DocumentModel } from '../models/Document.js';
import { DocumentChunk } from '../models/DocumentChunk.js';
import { VerificationReport } from '../models/VerificationReport.js';
import { assertDatabaseIsolation } from '../config/db.js';
import { discoverOfficialSource } from './sourceDiscovery.js';
import { analyzeContentAnomalies, compareDocumentWithReference } from './contentComparator.js';
import { classifyDocumentDeterministic, evaluateVersionComparison } from './decisionEngine.js';
import { recordAuditEvent } from '../utils/auditLogger.js';

/**
 * Executes the complete multi-layer verification pipeline for a stored DocumentModel
 * and persists the VerificationReport + updates DocumentModel and DocumentChunk statuses.
 */
export const verifyDocumentById = async ({
  documentId,
  ownerId,
  allowExternalSearch = false,
  useGeminiComparison = true,
  ipAddress = null,
}) => {
  assertDatabaseIsolation();

  const document = await DocumentModel.findOne({ _id: documentId, ownerId });
  if (!document) {
    return null;
  }

  // Layer B & C: Official Source Discovery & Trusted Registry lookup
  const { matchedReference, sourceVerification } = await discoverOfficialSource(document, {
    allowExternalSearch,
    isEvaluation: Boolean(document.isEvaluation),
  });

  // Layer D: SHA-256 Fingerprint Verification
  let fingerprintVerification;
  if (!matchedReference) {
    fingerprintVerification = {
      status: 'unavailable',
      uploadedSha256: document.sha256Fingerprint,
      referenceSha256: null,
      note: 'No authenticated reference fingerprint is available for comparison.',
    };
  } else if (document.sha256Fingerprint === matchedReference.sha256Fingerprint) {
    fingerprintVerification = {
      status: 'match',
      uploadedSha256: document.sha256Fingerprint,
      referenceSha256: matchedReference.sha256Fingerprint,
      note: 'Cryptographic SHA-256 hash matches the authenticated reference exactly.',
    };
  } else {
    fingerprintVerification = {
      status: 'mismatch',
      uploadedSha256: document.sha256Fingerprint,
      referenceSha256: matchedReference.sha256Fingerprint,
      note: 'SHA-256 fingerprint differs from the authenticated reference; inspecting content and version differences.',
    };
  }

  // Layer F: Digital Signature info (captured during pdfInspector extraction)
  const signatureVerification = document.extractedMetadata?.signatureVerification || {
    status: document.extractedMetadata?.hasDigitalSignature ? 'present_untrusted_ca' : 'unavailable',
    hasSignatureDictionary: Boolean(document.extractedMetadata?.hasDigitalSignature),
    byteRangeIntact: null,
    signerInfo: null,
    reason: document.extractedMetadata?.hasDigitalSignature
      ? 'Signature dictionary detected.'
      : 'No embedded PDF digital signature was present.',
  };

  // Layer E: AI-Powered + Deterministic Content Comparison (when reference exists & hashes differ)
  let contentDifferences = [];
  if (matchedReference && fingerprintVerification.status !== 'match') {
    const uploadedPages =
      Array.isArray(document.pages) && document.pages.length > 0
        ? document.pages
        : [{ pageNumber: 1, text: document.extractedText || document.previewText || '' }];

    const referencePages =
      Array.isArray(matchedReference.pages) && matchedReference.pages.length > 0
        ? matchedReference.pages
        : [{ pageNumber: 1, text: matchedReference.extractedText || '' }];

    contentDifferences = await compareDocumentWithReference({
      uploadedPages,
      referencePages,
      useGemini: useGeminiComparison,
    });
  }

  // Layer F2: Version Comparison
  const versionComparison = evaluateVersionComparison({
    document,
    matchedReference,
    contentDifferences,
  });

  // Layer G: AI Content Anomaly Detection (risk indicator only)
  const anomalyDetection = analyzeContentAnomalies(
    Array.isArray(document.pages) && document.pages.length > 0
      ? document.pages
      : [{ pageNumber: 1, text: document.extractedText || document.previewText || '' }]
  );

  // Deterministic Classification Decision Engine
  const decision = classifyDocumentDeterministic({
    document,
    sourceVerification,
    fingerprintVerification,
    signatureVerification,
    versionComparison,
    contentDifferences,
    anomalyDetection,
  });

  const verifiedAt = new Date();

  const reportPayload = {
    documentId: document._id,
    ownerId,
    classification: decision.classification,
    shortExplanation: decision.shortExplanation,
    detailedReason: decision.detailedReason,
    missingEvidence: decision.missingEvidence,
    affectedPageNumbers: decision.affectedPageNumbers,
    sourceVerification,
    fingerprintVerification,
    signatureVerification,
    versionComparison,
    contentDifferences,
    anomalyDetection,
    verifiedAt,
    isEvaluation: Boolean(document.isEvaluation),
  };

  const report = await VerificationReport.findOneAndUpdate(
    { documentId: document._id },
    { $set: reportPayload },
    { upsert: true, new: true, runValidators: true }
  ).lean();

  document.classification = decision.classification;
  document.verificationSummary = {
    shortExplanation: decision.shortExplanation,
    officialSourceUrl: sourceVerification.officialSourceUrl,
    matchedReferenceId: matchedReference?._id || null,
    verifiedAt,
  };
  await document.save();

  await DocumentChunk.updateMany(
    { documentId: document._id },
    { $set: { verificationStatus: decision.classification } }
  );

  await recordAuditEvent({
    ownerId,
    action: 'document_verified',
    documentId: document._id,
    details: {
      classification: decision.classification,
      fingerprintStatus: fingerprintVerification.status,
      differencesCount: contentDifferences.length,
    },
    ipAddress,
  });

  return {
    document: document.toObject(),
    report,
  };
};
