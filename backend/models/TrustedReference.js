import mongoose from 'mongoose';

const referencePageSchema = new mongoose.Schema(
  {
    pageNumber: { type: Number, required: true },
    text: { type: String, default: '' },
  },
  { _id: false }
);

const trustedReferenceSchema = new mongoose.Schema(
  {
    title: {
      type: String,
      required: true,
      trim: true,
    },
    normalizedTitle: {
      type: String,
      required: true,
      index: true,
    },
    publisher: {
      type: String,
      required: true,
      trim: true,
    },
    normalizedPublisher: {
      type: String,
      required: true,
      index: true,
    },
    officialSourceUrl: {
      type: String,
      required: true,
      trim: true,
    },
    sha256Fingerprint: {
      type: String,
      required: true,
      index: true,
    },
    version: {
      type: String,
      default: '1.0',
      trim: true,
    },
    documentCode: {
      type: String,
      default: '',
      trim: true,
    },
    publicationDate: {
      type: String,
      default: '',
    },
    verificationDate: {
      type: Date,
      default: Date.now,
    },
    authenticationMethod: {
      type: String,
      required: true,
      enum: [
        'official_portal_retrieval',
        'cryptographic_publisher_hash',
        'authorized_registry_import',
        'evaluation_ground_truth',
      ],
    },
    extractedText: {
      type: String,
      default: '',
    },
    pages: {
      type: [referencePageSchema],
      default: [],
    },
    createdByOwnerId: {
      type: String,
      default: 'system',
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

trustedReferenceSchema.index({ normalizedTitle: 1, normalizedPublisher: 1 });

export const TrustedReference = mongoose.model('TrustedReference', trustedReferenceSchema);
