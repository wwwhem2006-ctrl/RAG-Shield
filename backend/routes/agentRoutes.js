import { Router } from 'express';
import { requireDatabase } from '../config/db.js';
import {
  approveAgentAction,
  listAgents,
  listExecutionLogs,
  runAgentEndpoint,
} from '../controllers/agentController.js';

const router = Router();

router.get('/', listAgents);
router.post('/execute', requireDatabase, runAgentEndpoint);
router.post('/approve', requireDatabase, approveAgentAction);
router.get('/logs', requireDatabase, listExecutionLogs);

export default router;
