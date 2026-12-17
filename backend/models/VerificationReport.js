import mongoose from 'mongoose';

const contentDifferenceSchema = new mongoose.Schema(
  {
    category: {
      type: String,
      enum: [
        'modified_numerical_value',
        'altered_policy_statement',
        'removed_information',
        'inserted_passage',
        'changed_date',
        'contradictory_information',
        'eligibility_rule_change',
        'suspicious_embedded_instruction',
      ],
      required: true,
    },
    severity: {
      type: String,
      enum: ['low', 'medium', 'high', 'critical'],
      default: 'medium',
    },
    pageNumber: { type: Number, default: null },
    referencePageNumber: { type: Number, default: null },
    originalPassage: { type: String, default: '' },
    uploadedPassage: { type: String, default: '' },
    explanation: { type: String, required: true },
  },
  { _id: false }
);

const anomalyIndicatorSchema = new mongoose.Schema(
  {
    type: { type: String, required: true },
    severity: {
      type: String,
      enum: ['low', 'medium', 'high'],
      default: 'low',
    },
    pageNumber: { type: Number, default: null },
    excerpt: { type: String, default: '' },
    explanation: { type: String, required: true },
  },
  { _id: false }
);

const verificationReportSchema = new mongoose.Schema(
  {
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Document',
      required: true,
      unique: true,
      index: true,
    },
    ownerId: {
      type: String,
      required: true,
      index: true,
    },
    classification: {
      type: String,
      enum: ['verified', 'unverified', 'suspicious'],
      required: true,
      index: true,
    },
    shortExplanation: {
      type: String,
      required: true,
    },
    detailedReason: {
      type: String,
      required: true,
    },
    missingEvidence: {
      type: [String],
      default: [],
    },
    affectedPageNumbers: {
      type: [Number],
      default: [],
    },
    sourceVerification: {
      status: {
        type: String,
        enum: [
          'authenticated_registry',
          'authenticated_official_web',
          'publisher_mismatch',
          'unavailable',
        ],
        required: true,
      },
      officialSourceUrl: { type: String, default: null },
      publisherVerified: { type: Boolean, default: false },
      claimedPublisher: { type: String, default: '' },
      verifiedPublisher: { type: String, default: '' },
      sourceReliability: { type: String, default: 'unknown' },
      searchQueriesUsed: { type: [String], default: [] },
      externalSearchPermitted: { type: Boolean, default: false },
      verificationDate: { type: Date, default: Date.now },
      limitation: { type: String, default: null },
      matchedReferenceId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'TrustedReference',
        default: null,
      },
      matchedReferenceTitle: { type: String, default: null },
      matchedReferenceVersion: { type: String, default: null },
      matchedReferencePubDate: { type: String, default: null },
      authenticationMethod: { type: String, default: null },
    },
    fingerprintVerification: {
      status: {
        type: String,
        enum: ['match', 'mismatch', 'unavailable'],
        required: true,
      },
      uploadedSha256: { type: String, required: true },
      referenceSha256: { type: String, default: null },
      note: { type: String, default: '' },
    },
    signatureVerification: {
      status: {
        type: String,
        enum: ['valid', 'present_untrusted_ca', 'tampered', 'unavailable'],
        required: true,
      },
      hasSignatureDictionary: { type: Boolean, default: false },
      byteRangeIntact: { type: Boolean, default: null },
      signerInfo: { type: String, default: null },
      reason: { type: String, default: '' },
    },
    versionComparison: {
      status: {
        type: String,
        enum: ['exact_match', 'legitimate_update', 'version_mismatch', 'unavailable'],
        required: true,
      },
      uploadedVersion: { type: String, default: null },
      referenceVersion: { type: String, default: null },
      uploadedDate: { type: String, default: null },
      referenceDate: { type: String, default: null },
      explanation: { type: String, default: '' },
    },
    contentDifferences: {
      type: [contentDifferenceSchema],
      default: [],
    },
    anomalyDetection: {
      riskLevel: {
        type: String,
        enum: ['low', 'medium', 'high'],
        default: 'low',
      },
      indicators: {
        type: [anomalyIndicatorSchema],
        default: [],
      },
      summary: { type: String, default: '' },
    },
    verifiedAt: {
      type: Date,
      default: Date.now,
    },
    isEvaluation: {
      type: Boolean,
      default: false,
      index: true,
    },
  },
  {
    timestamps: true,
  }
);

export const VerificationReport = mongoose.model('VerificationReport', verificationReportSchema);
