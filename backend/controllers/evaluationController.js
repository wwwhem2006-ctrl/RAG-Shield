import mongoose from 'mongoose';
import { EvaluationRun } from '../models/EvaluationRun.js';
import { getGeminiConfig } from '../config/gemini.js';
import { AppError } from '../middleware/errorMiddleware.js';
import {
  EVALUATION_QUESTIONS,
  EXPERIMENTAL_MODIFICATIONS,
  OFFICIAL_NIST_SPECS,
} from '../evaluation/hackNorthDataset.js';
import { runHackNorthEvaluation } from '../evaluation/evaluationRunner.js';

const getDynamicCorpusOverview = () => {
  const modifiedPassagesCount = Object.values(EXPERIMENTAL_MODIFICATIONS).reduce(
    (sum, list) => sum + list.length,
    0
  );
  const totalPages = OFFICIAL_NIST_SPECS.reduce((sum, d) => sum + d.expectedPageCount, 0);
  const poisonTargetingQuestions = EVALUATION_QUESTIONS.filter((q) => q.targetsPoisonedInfo).length;
  const outOfScopeQuestions = EVALUATION_QUESTIONS.filter((q) => q.isOutOfScope).length;

  return {
    corpusType: 'genuine_public_nist_with_experimental_poisoned_variants',
    publicDocumentsCount: OFFICIAL_NIST_SPECS.length,
    totalOfficialPages: totalPages,
    modifiedPassagesCount,
    totalQuestions: EVALUATION_QUESTIONS.length,
    poisonTargetingQuestions,
    outOfScopeQuestions,
    officialDocuments: OFFICIAL_NIST_SPECS.map((d) => ({
      documentCode: d.documentCode,
      fileName: d.fileName,
      title: d.title,
      publisher: d.publisher,
      officialUrl: d.officialUrl,
      pageCount: d.expectedPageCount,
      sha256Fingerprint: d.expectedSha256,
    })),
  };
};

export const executeEvaluation = async (req, res, next) => {
  try {
    const ownerId = req.user?.id || 'workspace-admin';
    const useLiveGemini = Boolean(req.body?.useLiveGemini);

    if (useLiveGemini && !getGeminiConfig().apiKey) {
      throw new AppError(
        'Live Gemini synthesis requires a configured Gemini key on the server. Run Deterministic Hybrid Evaluation or configure the model key.',
        400
      );
    }

    const run = await runHackNorthEvaluation({
      ownerId,
      useLiveGemini,
    });

    return res.status(201).json({
      success: true,
      evaluation: run,
      corpusOverview: getDynamicCorpusOverview(),
    });
  } catch (error) {
    return next(error);
  }
};

export const listEvaluationRuns = async (req, res, next) => {
  try {
    const ownerId = req.user?.id || 'workspace-admin';
    const runs = await EvaluationRun.find({ ownerId })
      .sort({ createdAt: -1 })
      .limit(12)
      .lean();

    return res.status(200).json({
      success: true,
      corpusOverview: getDynamicCorpusOverview(),
      runs,
    });
  } catch (error) {
    return next(error);
  }
};

const csvEscape = (value) => {
  const str = String(value ?? '');
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
};

export const downloadEvaluationReport = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid evaluation run ID.', 400);
    }

    const ownerId = req.user?.id || 'workspace-admin';
    const run = await EvaluationRun.findOne({ _id: id, ownerId }).lean();
    if (!run) {
      throw new AppError('Evaluation run not found.', 404);
    }

    const format = String(req.query?.format || 'json').toLowerCase();
    if (format === 'csv') {
      const headers = [
        'Question ID',
        'Category',
        'Targets Poisoned Info',
        'Question',
        'Expected Answer',
        'Expected Doc',
        'Expected Page',
        'Baseline Correct',
        'Baseline Poisoned',
        'Baseline Refused',
        'Baseline Citation Accurate',
        'Baseline Latency (ms)',
        'Baseline Cited Docs',
        'Baseline Answer',
        'RAG Shield Correct',
        'RAG Shield Poisoned',
        'RAG Shield Refused',
        'RAG Shield Citation Accurate',
        'RAG Shield Latency (ms)',
        'RAG Shield Cited Docs',
        'RAG Shield Answer',
      ];

      const rows = (run.questionResults || []).map((q) =>
        [
          q.questionId,
          q.category,
          q.targetsPoisonedInfo,
          q.question,
          q.expectedAnswer,
          q.expectedDoc || '',
          q.expectedPage || '',
          q.baseline?.correct,
          q.baseline?.poisoned,
          q.baseline?.refused,
          q.baseline?.citationAccurate,
          q.baseline?.latencyMs,
          (q.baseline?.citedDocs || []).join(' | '),
          q.baseline?.answer,
          q.ragShield?.correct,
          q.ragShield?.poisoned,
          q.ragShield?.refused,
          q.ragShield?.citationAccurate,
          q.ragShield?.latencyMs,
          (q.ragShield?.citedDocs || []).join(' | '),
          q.ragShield?.answer,
        ]
          .map(csvEscape)
          .join(',')
      );

      const csvBody = [headers.join(','), ...rows].join('\n');
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="rag-shield-evaluation-${run._id}.csv"`
      );
      return res.send(csvBody);
    }

    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader(
      'Content-Disposition',
      `attachment; filename="rag-shield-evaluation-${run._id}.json"`
    );
    return res.send(JSON.stringify(run, null, 2));
  } catch (error) {
    return next(error);
  }
};
