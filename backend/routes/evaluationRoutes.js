import { Router } from 'express';
import { requireDatabase } from '../config/db.js';
import { executeEvaluation, listEvaluationRuns } from '../controllers/evaluationController.js';

const router = Router();

router.use(requireDatabase);

router.get('/', listEvaluationRuns);
router.post('/run', executeEvaluation);

export default router;
