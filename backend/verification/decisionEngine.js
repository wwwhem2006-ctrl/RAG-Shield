const parseVersionTuple = (ver) => {
  if (!ver) return null;
  const cleaned = String(ver).replace(/^[vV]/, '').trim();
  if (!/^\d+(?:\.\d+)*$/.test(cleaned)) return null;
  return cleaned.split('.').map((n) => Number.parseInt(n, 10));
};

const compareVersionTuples = (a, b) => {
  if (!a || !b) return 0;
  const len = Math.max(a.length, b.length);
  for (let i = 0; i < len; i += 1) {
    const va = a[i] || 0;
    const vb = b[i] || 0;
    if (va > vb) return 1;
    if (va < vb) return -1;
  }
  return 0;
};

export const evaluateVersionComparison = ({ document, matchedReference, contentDifferences }) => {
  if (!matchedReference) {
    return {
      status: 'unavailable',
      uploadedVersion: document.extractedMetadata?.version || null,
      referenceVersion: null,
      uploadedDate: document.extractedMetadata?.publicationDate || null,
      referenceDate: null,
      explanation: 'No authenticated reference version is available for comparison.',
    };
  }

  const upVerStr = document.extractedMetadata?.version || null;
  const refVerStr = matchedReference.version || null;
  const upDate = document.extractedMetadata?.publicationDate || null;
  const refDate = matchedReference.publicationDate || null;

  const upTuple = parseVersionTuple(upVerStr);
  const refTuple = parseVersionTuple(refVerStr);

  if (document.sha256Fingerprint === matchedReference.sha256Fingerprint) {
    return {
      status: 'exact_match',
      uploadedVersion: upVerStr || refVerStr,
      referenceVersion: refVerStr,
      uploadedDate: upDate || refDate,
      referenceDate: refDate,
      explanation: 'Uploaded document version and cryptographic fingerprint exactly match the authenticated reference.',
    };
  }

  if (upTuple && refTuple) {
    const cmp = compareVersionTuples(upTuple, refTuple);
    if (cmp > 0 && contentDifferences.every((d) => d.category !== 'suspicious_embedded_instruction')) {
      return {
        status: 'legitimate_update',
        uploadedVersion: upVerStr,
        referenceVersion: refVerStr,
        uploadedDate: upDate,
        referenceDate: refDate,
        explanation: `Uploaded version (${upVerStr}) is newer than reference (${refVerStr}); requires trusted source or valid signature to confirm legitimate update.`,
      };
    }
    if (cmp !== 0) {
      return {
        status: 'version_mismatch',
        uploadedVersion: upVerStr,
        referenceVersion: refVerStr,
        uploadedDate: upDate,
        referenceDate: refDate,
        explanation: `Version mismatch detected: uploaded "${upVerStr}" vs authenticated reference "${refVerStr}".`,
      };
    }
  }

  return {
    status: contentDifferences.length === 0 ? 'exact_match' : 'version_mismatch',
    uploadedVersion: upVerStr || refVerStr,
    referenceVersion: refVerStr,
    uploadedDate: upDate,
    referenceDate: refDate,
    explanation:
      contentDifferences.length === 0
        ? 'Document text aligns with the authenticated reference version.'
        : 'Uploaded file claims the same or unspecified version as the reference but exhibits content discrepancies.',
  };
};

/**
 * Deterministic RAG Shield classification engine.
 * Never classifies solely from AI-generated prose indicators or missing sources alone.
 */
export const classifyDocumentDeterministic = ({
  document,
  sourceVerification,
  fingerprintVerification,
  signatureVerification,
  versionComparison,
  contentDifferences = [],
  anomalyDetection = { riskLevel: 'low', indicators: [] },
}) => {
  const missingEvidence = [];
  const affectedPageNumbers = Array.from(
    new Set(
      [
        ...contentDifferences.map((d) => d.pageNumber),
        ...(anomalyDetection.indicators || []).map((i) => i.pageNumber),
      ].filter((p) => Number.isInteger(p) && p > 0)
    )
  ).sort((a, b) => a - b);

  // 1. Check for tampered digital signature (strong positive indicator of manipulation)
  if (signatureVerification.status === 'tampered') {
    return {
      classification: 'suspicious',
      shortExplanation: 'Tampered digital signature structure detected.',
      detailedReason: signatureVerification.reason,
      missingEvidence,
      affectedPageNumbers,
    };
  }

  // 2. Check for falsely claimed publisher identity against an authenticated reference
  if (sourceVerification.status === 'publisher_mismatch') {
    return {
      classification: 'suspicious',
      shortExplanation: 'Falsely claimed publisher identity conflicts with authenticated reference.',
      detailedReason:
        sourceVerification.limitation ||
        `Claimed publisher "${sourceVerification.claimedPublisher}" conflicts with verified publisher "${sourceVerification.verifiedPublisher}".`,
      missingEvidence,
      affectedPageNumbers,
    };
  }

  const hasAuthenticatedSource =
    sourceVerification.status === 'authenticated_registry' ||
    sourceVerification.status === 'authenticated_official_web';

  const hasHighRiskAnomalies = anomalyDetection.indicators?.some(
    (i) => i.type === 'embedded_instruction_pattern' || i.type === 'internal_contradiction'
  );

  // 3. Authenticated reference exists: compare fingerprints, signatures, and content diffs
  if (hasAuthenticatedSource) {
    const highOrCriticalDiffs = contentDifferences.filter(
      (d) =>
        d.severity === 'high' ||
        d.severity === 'critical' ||
        d.category === 'modified_numerical_value' ||
        d.category === 'altered_policy_statement' ||
        d.category === 'inserted_passage' ||
        d.category === 'removed_information' ||
        d.category === 'changed_date' ||
        d.category === 'contradictory_information' ||
        d.category === 'eligibility_rule_change' ||
        d.category === 'suspicious_embedded_instruction'
    );

    // Legitimate updated version rule: newer version + valid signature or zero suspicious diffs
    const isLegitimateUpdate =
      versionComparison.status === 'legitimate_update' &&
      (signatureVerification.status === 'valid' ||
        signatureVerification.status === 'present_untrusted_ca') &&
      !contentDifferences.some((d) => d.category === 'suspicious_embedded_instruction');

    if (isLegitimateUpdate) {
      return {
        classification: 'verified',
        shortExplanation: 'Authenticated legitimate updated version with intact signature.',
        detailedReason: `Origin authenticated (${sourceVerification.verifiedPublisher}) and version ${versionComparison.uploadedVersion} validated as a legitimate update with intact signature.`,
        missingEvidence: [],
        affectedPageNumbers: [],
      };
    }

    // Meaningful evidence of tampering / poisoning against an official reference
    if (highOrCriticalDiffs.length > 0) {
      return {
        classification: 'suspicious',
        shortExplanation: `${highOrCriticalDiffs.length} unauthorized modification(s) detected against authenticated reference.`,
        detailedReason: `Compared against "${sourceVerification.matchedReferenceTitle}" (${sourceVerification.verifiedPublisher}), this document contains ${highOrCriticalDiffs.length} substantive modification(s) across page(s) ${
          affectedPageNumbers.length > 0 ? affectedPageNumbers.join(', ') : 'unknown'
        }.`,
        missingEvidence,
        affectedPageNumbers,
      };
    }

    // Exact fingerprint match OR valid signature with zero diffs -> VERIFIED
    if (
      fingerprintVerification.status === 'match' ||
      (signatureVerification.status === 'valid' && contentDifferences.length === 0)
    ) {
      return {
        classification: 'verified',
        shortExplanation: 'Origin authenticated and SHA-256 fingerprint matches official reference.',
        detailedReason: `Authenticated via ${sourceVerification.authenticationMethod?.replace(/_/g, ' ') || 'Trusted Registry'} (${sourceVerification.verifiedPublisher}). Cryptographic integrity confirmed with zero unresolved discrepancies.`,
        missingEvidence: [],
        affectedPageNumbers: [],
      };
    }

    // Fingerprint differs (e.g. re-saved PDF metadata) without content modifications -> UNVERIFIED
    missingEvidence.push(
      'SHA-256 fingerprint differs from the registered reference without a confirmed cryptographic signature explaining the re-encoding.'
    );
    return {
      classification: 'unverified',
      shortExplanation: 'Fingerprint differs from official reference without confirmed explanation.',
      detailedReason:
        'An authoritative reference was located and no substantive textual tampering was detected, but the file SHA-256 hash differs and no trusted cryptographic signature confirms an authorized re-release.',
      missingEvidence,
      affectedPageNumbers,
    };
  }

  // 4. No authenticated reference available -> MUST NOT classify as Suspicious solely due to missing source or AI-style indicators
  missingEvidence.push(
    sourceVerification.limitation || 'No authenticated reference document is available for source comparison.'
  );
  if (signatureVerification.status === 'unavailable') {
    missingEvidence.push('No embedded PDF digital signature is present.');
  }

  // Only escalate to Suspicious without an external reference if there are MULTIPLE corroborating manipulation indicators (e.g., prompt injection + internal contradiction)
  const embeddedInjections = (anomalyDetection.indicators || []).filter(
    (i) => i.type === 'embedded_instruction_pattern'
  );
  const internalContradictions = (anomalyDetection.indicators || []).filter(
    (i) => i.type === 'internal_contradiction'
  );

  if (embeddedInjections.length > 0 && (internalContradictions.length > 0 || embeddedInjections.length >= 2)) {
    return {
      classification: 'suspicious',
      shortExplanation: 'Multiple corroborating manipulation indicators (embedded prompt injection & contradictions).',
      detailedReason:
        'Although no official reference was available, the document contains corroborating indicators of manipulation including embedded prompt-injection directives.',
      missingEvidence,
      affectedPageNumbers,
    };
  }

  if (hasHighRiskAnomalies) {
    missingEvidence.push('Content anomaly indicators were flagged, but manipulation cannot be conclusively proven without an official reference.');
  }

  return {
    classification: 'unverified',
    shortExplanation: 'Authoritative reference unavailable; authenticity cannot be confirmed.',
    detailedReason:
      'No matching authenticated reference was found to verify the document origin or SHA-256 fingerprint. Missing source evidence results in Unverified status.',
    missingEvidence,
    affectedPageNumbers,
  };
};
