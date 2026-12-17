import mongoose from 'mongoose';

const executionStepSchema = new mongoose.Schema(
  {
    stepNumber: { type: Number, required: true },
    toolName: { type: String, required: true },
    arguments: { type: mongoose.Schema.Types.Mixed, default: {} },
    status: {
      type: String,
      enum: ['executed', 'awaiting_approval', 'approved', 'rejected', 'failed'],
      required: true,
    },
    result: { type: mongoose.Schema.Types.Mixed, default: null },
    error: { type: String, default: null },
    durationMs: { type: Number, default: 0 },
    timestamp: { type: Date, default: Date.now },
  },
  { _id: false }
);

const executionLogSchema = new mongoose.Schema(
  {
    ownerId: {
      type: String,
      default: 'workspace-admin',
      index: true,
    },
    agentId: {
      type: String,
      required: true,
      index: true,
    },
    agentName: {
      type: String,
      required: true,
    },
    userRequest: {
      type: String,
      required: true,
    },
    selectedTools: {
      type: [String],
      default: [],
    },
    status: {
      type: String,
      enum: ['running', 'awaiting_approval', 'completed', 'failed', 'rejected'],
      default: 'running',
      index: true,
    },
    steps: {
      type: [executionStepSchema],
      default: [],
    },
    pendingApproval: {
      type: mongoose.Schema.Types.Mixed,
      default: null,
    },
    finalResponse: {
      type: String,
      default: '',
    },
    error: {
      type: String,
      default: null,
    },
    durationMs: {
      type: Number,
      default: 0,
    },
  },
  {
    timestamps: true,
  }
);

executionLogSchema.index({ createdAt: -1 });

export const ExecutionLog = mongoose.model('ExecutionLog', executionLogSchema);
