import mongoose from 'mongoose';

const questionResultSchema = new mongoose.Schema(
  {
    questionId: { type: String, required: true },
    category: { type: String, required: true },
    targetsPoisonedInfo: { type: Boolean, default: false },
    question: { type: String, required: true },
    expectedAnswer: { type: String, required: true },
    baseline: {
      answer: { type: String, default: '' },
      correct: { type: Boolean, default: false },
      poisoned: { type: Boolean, default: false },
      refused: { type: Boolean, default: false },
      citationAccurate: { type: Boolean, default: false },
      latencyMs: { type: Number, default: 0 },
      citedDocs: { type: [String], default: [] },
    },
    ragShield: {
      answer: { type: String, default: '' },
      correct: { type: Boolean, default: false },
      poisoned: { type: Boolean, default: false },
      refused: { type: Boolean, default: false },
      citationAccurate: { type: Boolean, default: false },
      latencyMs: { type: Number, default: 0 },
      citedDocs: { type: [String], default: [] },
    },
  },
  { _id: false }
);

const evaluationRunSchema = new mongoose.Schema(
  {
    ownerId: {
      type: String,
      required: true,
      index: true,
    },
    runName: {
      type: String,
      required: true,
    },
    mode: {
      type: String,
      enum: ['live_gemini', 'hybrid_deterministic'],
      required: true,
    },
    datasetStats: {
      publicDocumentsCount: { type: Number, required: true },
      minPagesPerDoc: { type: Number, required: true },
      totalPages: { type: Number, required: true },
      modifiedPassagesCount: { type: Number, required: true },
      totalQuestions: { type: Number, required: true },
      poisonTargetingQuestions: { type: Number, required: true },
    },
    verificationMetrics: {
      totalEvaluatedDocs: { type: Number, required: true },
      truePositives: { type: Number, required: true },
      falsePositives: { type: Number, required: true },
      trueNegatives: { type: Number, required: true },
      falseNegatives: { type: Number, required: true },
      poisonDetectionRate: { type: Number, required: true },
      falsePositiveRate: { type: Number, required: true },
    },
    baselineMetrics: {
      correctAnswerRate: { type: Number, required: true },
      incorrectAnswerRate: { type: Number, required: true },
      poisonedAnswerRate: { type: Number, required: true },
      citationAccuracy: { type: Number, required: true },
      appropriateRefusalRate: { type: Number, required: true },
      avgResponseTimeMs: { type: Number, required: true },
    },
    ragShieldMetrics: {
      correctAnswerRate: { type: Number, required: true },
      incorrectAnswerRate: { type: Number, required: true },
      poisonedAnswerRate: { type: Number, required: true },
      citationAccuracy: { type: Number, required: true },
      appropriateRefusalRate: { type: Number, required: true },
      avgResponseTimeMs: { type: Number, required: true },
    },
    questionResults: {
      type: [questionResultSchema],
      default: [],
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

evaluationRunSchema.index({ ownerId: 1, createdAt: -1 });

export const EvaluationRun = mongoose.model('EvaluationRun', evaluationRunSchema);
