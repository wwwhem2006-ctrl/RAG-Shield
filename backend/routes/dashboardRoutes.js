import { Router } from 'express';
import {
  getDashboardStats,
  getHealth,
  getSettingsOverview,
} from '../controllers/dashboardController.js';

const router = Router();

router.get('/health', getHealth);
router.get('/dashboard', getDashboardStats);
router.get('/settings', getSettingsOverview);

export default router;
