import { Router } from 'express';
import { requireDatabase } from '../config/db.js';
import {
  downloadEvaluationReport,
  executeEvaluation,
  listEvaluationRuns,
} from '../controllers/evaluationController.js';

const router = Router();

router.use(requireDatabase);

router.get('/', listEvaluationRuns);
router.post('/run', executeEvaluation);
router.get('/:id/report', downloadEvaluationReport);

export default router;
