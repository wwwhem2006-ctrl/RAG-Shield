import mongoose from 'mongoose';

const pageSchema = new mongoose.Schema(
  {
    pageNumber: { type: Number, required: true },
    text: { type: String, default: '' },
    wordCount: { type: Number, default: 0 },
    isScanned: { type: Boolean, default: false },
  },
  { _id: false }
);

const documentSchema = new mongoose.Schema(
  {
    ownerId: {
      type: String,
      required: true,
      index: true,
      default: 'workspace-admin',
    },
    filename: {
      type: String,
      required: true,
      trim: true,
    },
    originalName: {
      type: String,
      required: true,
      trim: true,
    },
    fileType: {
      type: String,
      enum: ['pdf', 'txt'],
      required: true,
    },
    mimeType: {
      type: String,
      required: true,
    },
    fileSize: {
      type: Number,
      required: true,
      min: 0,
    },
    pageCount: {
      type: Number,
      default: null,
    },
    chunkCount: {
      type: Number,
      default: 0,
    },
    embeddingDimension: {
      type: Number,
      required: true,
    },
    embeddingModel: {
      type: String,
      required: true,
    },
    sha256Fingerprint: {
      type: String,
      required: true,
      index: true,
    },
    storagePath: {
      type: String,
      default: null,
    },
    isScanned: {
      type: Boolean,
      default: false,
    },
    ocrStatus: {
      type: String,
      enum: ['not_needed', 'applied', 'unconfigured', 'failed'],
      default: 'not_needed',
    },
    status: {
      type: String,
      enum: ['uploaded', 'processing', 'indexed', 'failed'],
      default: 'processing',
    },
    classification: {
      type: String,
      enum: ['pending', 'verified', 'unverified', 'suspicious'],
      default: 'pending',
      index: true,
    },
    verificationSummary: {
      shortExplanation: { type: String, default: '' },
      officialSourceUrl: { type: String, default: null },
      matchedReferenceId: {
        type: mongoose.Schema.Types.ObjectId,
        ref: 'TrustedReference',
        default: null,
      },
      verifiedAt: { type: Date, default: null },
    },
    errorMessage: {
      type: String,
      default: null,
    },
    previewText: {
      type: String,
      default: '',
    },
    extractedText: {
      type: String,
      default: '',
    },
    pages: {
      type: [pageSchema],
      default: [],
    },
    extractedMetadata: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({ metadataTrusted: false }),
    },
    metadata: {
      type: mongoose.Schema.Types.Mixed,
      default: {},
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

documentSchema.index({ ownerId: 1, createdAt: -1 });
documentSchema.index({ ownerId: 1, sha256Fingerprint: 1 });
documentSchema.index({ ownerId: 1, classification: 1 });

export const DocumentModel = mongoose.model('Document', documentSchema);
