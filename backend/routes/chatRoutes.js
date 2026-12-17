import { Router } from 'express';
import { requireDatabase } from '../config/db.js';
import {
  clearAllConversations,
  deleteConversation,
  listConversations,
  sendChatMessage,
} from '../controllers/chatController.js';

const router = Router();

router.use(requireDatabase);

router.post('/', sendChatMessage);
router.get('/conversations', listConversations);
router.delete('/conversations', clearAllConversations);
router.delete('/conversations/:id', deleteConversation);

export default router;
