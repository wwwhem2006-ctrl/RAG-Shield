import mongoose from 'mongoose';

const documentChunkSchema = new mongoose.Schema(
  {
    ownerId: {
      type: String,
      required: true,
      index: true,
      default: 'workspace-admin',
    },
    documentId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Document',
      required: true,
      index: true,
    },
    documentName: {
      type: String,
      required: true,
    },
    chunkIndex: {
      type: Number,
      required: true,
    },
    pageNumber: {
      type: Number,
      default: null,
    },
    content: {
      type: String,
      required: true,
    },
    originalPassage: {
      type: String,
      default: '',
    },
    verificationStatus: {
      type: String,
      enum: ['pending', 'verified', 'unverified', 'suspicious'],
      default: 'pending',
      index: true,
    },
    charCount: {
      type: Number,
      required: true,
    },
    embedding: {
      type: [Number],
      required: true,
    },
    embeddingModel: {
      type: String,
      required: true,
    },
    embeddingDimension: {
      type: Number,
      required: true,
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

documentChunkSchema.index({ ownerId: 1, documentId: 1, chunkIndex: 1 });
documentChunkSchema.index({ ownerId: 1, verificationStatus: 1 });

export const DocumentChunk = mongoose.model('DocumentChunk', documentChunkSchema);
