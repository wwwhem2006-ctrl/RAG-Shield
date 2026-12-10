import path from 'path';
import multer from 'multer';
import { AppError } from './errorMiddleware.js';

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB
const ALLOWED_EXTENSIONS = new Set(['.pdf', '.txt']);
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/x-pdf',
  'text/plain',
]);

const storage = multer.memoryStorage();

const fileFilter = (_req, file, cb) => {
  const ext = path.extname(file.originalname || '').toLowerCase();
  const mime = (file.mimetype || '').toLowerCase();

  if (!ALLOWED_EXTENSIONS.has(ext)) {
    return cb(
      new AppError(
        `Unsupported file extension "${ext || 'unknown'}". Only .pdf and .txt files are allowed.`,
        400
      )
    );
  }

  if (!ALLOWED_MIME_TYPES.has(mime)) {
    return cb(
      new AppError(
        `Unsupported MIME type "${mime || 'unknown'}". Expected application/pdf or text/plain.`,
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
