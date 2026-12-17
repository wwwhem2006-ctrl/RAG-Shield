import mongoose from 'mongoose';

const sourceReferenceSchema = new mongoose.Schema(
  {
    documentId: { type: String },
    documentName: { type: String, required: true },
    chunkIndex: { type: Number, required: true },
    pageNumber: { type: Number, default: null },
    verificationStatus: {
      type: String,
      enum: ['pending', 'verified', 'unverified', 'suspicious'],
      default: 'unverified',
    },
    score: { type: Number, default: null },
    excerpt: { type: String, default: '' },
    originalPassage: { type: String, default: '' },
  },
  { _id: false }
);

const messageSchema = new mongoose.Schema(
  {
    role: {
      type: String,
      enum: ['user', 'assistant'],
      required: true,
    },
    content: {
      type: String,
      required: true,
    },
    mode: {
      type: String,
      enum: ['general', 'rag', 'agent'],
      default: 'rag',
    },
    language: {
      type: String,
      default: 'en',
    },
    sources: {
      type: [sourceReferenceSchema],
      default: [],
    },
    agentRunId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ExecutionLog',
      default: null,
    },
    pendingApproval: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    error: {
      type: Boolean,
      default: false,
    },
    createdAt: {
      type: Date,
      default: Date.now,
    },
  },
  { _id: true }
);

const conversationSchema = new mongoose.Schema(
  {
    ownerId: {
      type: String,
      required: true,
      index: true,
      default: 'workspace-admin',
    },
    title: {
      type: String,
      required: true,
      trim: true,
      default: 'New Conversation',
    },
    mode: {
      type: String,
      enum: ['general', 'rag', 'agent'],
      default: 'rag',
    },
    agentId: {
      type: String,
      default: null,
    },
    selectedDocumentIds: {
      type: [String],
      default: [],
    },
    language: {
      type: String,
      default: 'auto',
    },
    acknowledgedRiskWarning: {
      type: Boolean,
      default: false,
    },
    messages: {
      type: [messageSchema],
      default: [],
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

conversationSchema.index({ ownerId: 1, updatedAt: -1 });

export const Conversation = mongoose.model('Conversation', conversationSchema);
