import path from 'path';
import multer from 'multer';
import { AppError } from './errorMiddleware.js';

const MAX_FILE_SIZE_BYTES = 25 * 1024 * 1024; // 25 MB per PDF (supports 50+ page documents)
const MAX_FILES_PER_BATCH = 15;
const ALLOWED_EXTENSIONS = new Set(['.pdf', '.txt']);
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/x-pdf',
  'application/octet-stream', // Some browsers send octet-stream for PDFs; magic-bytes validated downstream
  'text/plain',
]);

const storage = multer.memoryStorage();

const fileFilter = (_req, file, cb) => {
  const ext = path.extname(file.originalname || '').toLowerCase();
  const mime = (file.mimetype || '').toLowerCase();

  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return cb(
      new AppError(
        `Unsupported file extension "${ext || 'unknown'}". Only .pdf (and .txt) files are allowed.`,
        400
      )
    );
  }

  if (mime && !ALLOWED_MIME_TYPES.has(mime)) {
    return cb(
      new AppError(
        `Unsupported MIME type "${mime}". Expected a valid PDF file.`,
        400
      )
    );
  }

  cb(null, true);
};

export const uploadSingleDocument = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: 1,
  },
}).single('file');

export const uploadMultipleDocuments = multer({
  storage,
  fileFilter,
  limits: {
    fileSize: MAX_FILE_SIZE_BYTES,
    files: MAX_FILES_PER_BATCH,
  },
}).array('files', MAX_FILES_PER_BATCH);
