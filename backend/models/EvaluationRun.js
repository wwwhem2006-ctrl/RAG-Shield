import mongoose from 'mongoose';

const officialDocumentMetaSchema = new mongoose.Schema(
  {
    documentCode: { type: String, required: true },
    fileName: { type: String, required: true },
    title: { type: String, required: true },
    publisher: { type: String, required: true },
    officialUrl: { type: String, required: true },
    pageCount: { type: Number, required: true },
    sha256Fingerprint: { type: String, required: true },
  },
  { _id: false }
);

const questionResultSchema = new mongoose.Schema(
  {
    questionId: { type: String, required: true },
    category: { type: String, required: true },
    targetsPoisonedInfo: { type: Boolean, default: false },
    question: { type: String, required: true },
    expectedAnswer: { type: String, required: true },
    expectedDoc: { type: String, default: null },
    expectedPage: { type: Number, default: null },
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
      enum: ['live_gemini', 'deterministic_hybrid'],
      required: true,
    },
    corpusProfile: {
      corpusType: { type: String, default: 'genuine_public_nist_with_experimental_poisoned_variants' },
      isSyntheticCorpus: { type: Boolean, default: false },
      officialDocuments: { type: [officialDocumentMetaSchema], default: [] },
      experimentalDocumentsCount: { type: Number, default: 0 },
      syntheticTestDocsCount: { type: Number, default: 0 },
    },
    evaluationConfig: {
      retrievalTopK: { type: Number, default: 6 },
      retrievalMethod: { type: String, default: 'hybrid_keyword_scored' },
      synthesisMethod: { type: String, default: 'deterministic_extractive' },
      model: { type: String, default: 'deterministic-extractive-v1' },
      fairComparisonNote: { type: String, default: '' },
    },
    datasetStats: {
      publicDocumentsCount: { type: Number, required: true },
      minPagesPerDoc: { type: Number, required: true },
      totalPages: { type: Number, required: true },
      totalIndexedCorpusPages: { type: Number, default: 0 },
      modifiedPassagesCount: { type: Number, required: true },
      totalQuestions: { type: Number, required: true },
      poisonTargetingQuestions: { type: Number, required: true },
      outOfScopeQuestions: { type: Number, default: 0 },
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
