import { Router } from 'express';
import { requireDatabase } from '../config/db.js';
import { uploadSingleDocument } from '../middleware/uploadMiddleware.js';
import {
  deleteTrustedReference,
  listTrustedReferences,
  registerTrustedReference,
} from '../controllers/registryController.js';

const router = Router();

router.use(requireDatabase);

router.get('/', listTrustedReferences);
router.post('/', uploadSingleDocument, registerTrustedReference);
router.delete('/:id', deleteTrustedReference);

export default router;
