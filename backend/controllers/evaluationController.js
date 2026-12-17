import { EvaluationRun } from '../models/EvaluationRun.js';
import { runHackNorthEvaluation } from '../evaluation/evaluationRunner.js';

export const executeEvaluation = async (req, res, next) => {
  try {
    const ownerId = req.user?.id || 'workspace-admin';
    const useLiveGemini = Boolean(req.body?.useLiveGemini);

    const run = await runHackNorthEvaluation({
      ownerId,
      useLiveGemini,
    });

    return res.status(201).json({
      success: true,
      evaluation: run,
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
      .limit(10)
      .lean();

    return res.status(200).json({
      success: true,
      runs,
    });
  } catch (error) {
    return next(error);
  }
};
