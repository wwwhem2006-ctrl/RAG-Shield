import { Router } from 'express';
import { requireDatabase } from '../config/db.js';
import { uploadMultipleDocuments, uploadSingleDocument } from '../middleware/uploadMiddleware.js';
import {
  deleteDocument,
  getDocumentById,
  getDocumentEvidence,
  listDocuments,
  replaceDocument,
  reverifyDocument,
  streamDocumentPdf,
  uploadDocuments,
  verifyDocumentsBatch,
} from '../controllers/documentController.js';

const router = Router();

router.use(requireDatabase);

router.post('/upload', uploadMultipleDocuments, uploadDocuments);
router.post('/upload-single', uploadSingleDocument, uploadDocuments);
router.post('/verify', verifyDocumentsBatch);
router.get('/', listDocuments);
router.get('/:id', getDocumentById);
router.get('/:id/evidence', getDocumentEvidence);
router.get('/:id/pdf', streamDocumentPdf);
router.post('/:id/reverify', reverifyDocument);
router.put('/:id/replace', uploadSingleDocument, replaceDocument);
router.delete('/:id', deleteDocument);

export default router;
