import path from 'path';
import { PDFParse } from 'pdf-parse';
import { AppError } from '../middleware/errorMiddleware.js';

const normalizeText = (text) =>
  String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/\u0000/g, '')
    .trim();

export const extractDocumentContent = async ({ buffer, originalName }) => {
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new AppError('Uploaded file buffer is empty.', 400);
  }

  const ext = path.extname(originalName || '').toLowerCase();

  if (ext === '.txt') {
    const text = normalizeText(buffer.toString('utf8'));
    if (!text) {
      throw new AppError('The uploaded TXT file does not contain any readable text.', 400);
    }

    return {
      fileType: 'txt',
      text,
      pageCount: null,
      pages: [{ pageNumber: null, text }],
      metadata: {
        characterCount: text.length,
      },
    };
  }

  if (ext === '.pdf') {
    let parser = null;
    try {
      parser = new PDFParse({ data: buffer });
      const result = await parser.getText();
      const rawPages = Array.isArray(result?.pages) ? result.pages : [];

      const pages = rawPages
        .map((page, index) => ({
          pageNumber: Number.isFinite(page.num) ? page.num : index + 1,
          text: normalizeText(page.text),
        }))
        .filter((page) => page.text.length > 0);

      const combinedText =
        pages.length > 0
          ? pages.map((page) => page.text).join('\n\n')
          : normalizeText(result?.text);

      if (!combinedText) {
        throw new AppError(
          'No extractable text was found in this PDF. Scanned image-only PDFs require OCR before indexing.',
          400
        );
      }

      const normalizedPages =
        pages.length > 0 ? pages : [{ pageNumber: 1, text: combinedText }];

      return {
        fileType: 'pdf',
        text: combinedText,
        pageCount: result?.total || normalizedPages.length,
        pages: normalizedPages,
        metadata: {
          characterCount: combinedText.length,
          totalPages: result?.total || normalizedPages.length,
        },
      };
    } catch (error) {
      if (error instanceof AppError) throw error;
      throw new AppError(`Failed to extract text from PDF: ${error.message}`, 400);
    } finally {
      if (parser && typeof parser.destroy === 'function') {
        await parser.destroy().catch(() => {});
      }
    }
  }

  throw new AppError(`Unsupported file type "${ext}". Only .pdf and .txt are supported.`, 400);
};
