import { domainConfig } from '../config/domain.js';
import { AppError } from '../middleware/errorMiddleware.js';

const findSplitPoint = (text, start, maxEnd) => {
  if (maxEnd >= text.length) return text.length;

  const minSearchStart = start + Math.floor((maxEnd - start) * 0.6);

  // Prefer paragraph break, then sentence end, then whitespace
  const paragraphBreak = text.lastIndexOf('\n\n', maxEnd);
  if (paragraphBreak > minSearchStart) return paragraphBreak + 2;

  const lineBreak = text.lastIndexOf('\n', maxEnd);
  if (lineBreak > minSearchStart) return lineBreak + 1;

  const sentenceBreak = Math.max(
    text.lastIndexOf('. ', maxEnd),
    text.lastIndexOf('? ', maxEnd),
    text.lastIndexOf('! ', maxEnd)
  );
  if (sentenceBreak > minSearchStart) return sentenceBreak + 2;

  const spaceBreak = text.lastIndexOf(' ', maxEnd);
  if (spaceBreak > minSearchStart) return spaceBreak + 1;

  return maxEnd;
};

export const splitIntoChunks = (pages, options = {}) => {
  const chunkSize = options.chunkSize ?? domainConfig.ragDefaults.chunkSize;
  const chunkOverlap = options.chunkOverlap ?? domainConfig.ragDefaults.chunkOverlap;

  if (!Number.isFinite(chunkSize) || chunkSize < 100) {
    throw new AppError('CHUNK_SIZE must be at least 100 characters.', 400);
  }
  if (!Number.isFinite(chunkOverlap) || chunkOverlap < 0 || chunkOverlap >= chunkSize) {
    throw new AppError('CHUNK_OVERLAP must be non-negative and smaller than CHUNK_SIZE.', 400);
  }

  const normalizedPages = Array.isArray(pages)
    ? pages
    : [{ pageNumber: null, text: String(pages || '') }];

  const chunks = [];
  let chunkIndex = 1;

  for (const page of normalizedPages) {
    const text = String(page.text || '').trim();
    if (!text) continue;

    let start = 0;
    while (start < text.length) {
      const targetEnd = Math.min(start + chunkSize, text.length);
      const end = findSplitPoint(text, start, targetEnd);
      const slice = text.slice(start, end).trim();

      if (slice.length > 0) {
        chunks.push({
          chunkIndex,
          pageNumber: page.pageNumber ?? null,
          content: slice,
          charCount: slice.length,
        });
        chunkIndex += 1;
      }

      if (end >= text.length) break;

      const nextStart = Math.max(end - chunkOverlap, start + 1);
      start = nextStart;
    }
  }

  return chunks;
};
