import { Router } from 'express';
import { requireDatabase } from '../config/db.js';
import { listTasks, updateTask } from '../controllers/taskController.js';

const router = Router();

router.use(requireDatabase);

router.get('/', listTasks);
router.patch('/:id', updateTask);

export default router;
