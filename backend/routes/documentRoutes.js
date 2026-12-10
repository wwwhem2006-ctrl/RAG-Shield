import { Router } from 'express';
import { requireDatabase } from '../config/db.js';
import { uploadSingleDocument } from '../middleware/uploadMiddleware.js';
import {
  deleteDocument,
  getDocumentById,
  listDocuments,
  uploadDocument,
} from '../controllers/documentController.js';

const router = Router();

router.use(requireDatabase);

router.post('/upload', uploadSingleDocument, uploadDocument);
router.get('/', listDocuments);
router.get('/:id', getDocumentById);
router.delete('/:id', deleteDocument);

export default router;
