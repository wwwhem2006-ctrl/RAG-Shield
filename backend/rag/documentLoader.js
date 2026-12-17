import { inspectAndExtractDocument } from '../verification/pdfInspector.js';

export const extractDocumentContent = async ({ buffer, originalName }) => {
  return inspectAndExtractDocument({ buffer, originalName });
};
