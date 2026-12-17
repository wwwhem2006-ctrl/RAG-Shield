import { Router } from 'express';
import { requireAuth } from '../middleware/authMiddleware.js';
import {
  getCurrentProfile,
  loginUser,
  registerUser,
  updatePreferences,
  verifyAccess,
} from '../controllers/authController.js';

const router = Router();

router.post('/register', registerUser);
router.post('/login', loginUser);
router.post('/verify', requireAuth, verifyAccess);
router.get('/me', requireAuth, getCurrentProfile);
router.patch('/preferences', requireAuth, updatePreferences);

export default router;
