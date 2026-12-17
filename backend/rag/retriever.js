import mongoose from 'mongoose';
import { DocumentModel } from '../models/Document.js';
import { domainConfig } from '../config/domain.js';
import { getGeminiConfig } from '../config/gemini.js';
import { generateEmbedding } from './embeddings.js';
import { searchHybridChunks } from './vectorStore.js';
import { logger } from '../utils/logger.js';

export const retrieveRelevantContext = async (query, options = {}) => {
  const ownerId = options.ownerId || 'workspace-admin';
  const isEvaluation = Boolean(options.isEvaluation);
  const allowUntrusted = Boolean(options.allowUntrusted);

  const docQuery = {
    ownerId,
    status: 'indexed',
    isEvaluation,
  };

  if (Array.isArray(options.documentIds) && options.documentIds.length > 0) {
    const validIds = options.documentIds
      .filter((id) => mongoose.Types.ObjectId.isValid(id))
      .map((id) => new mongoose.Types.ObjectId(id));
    if (validIds.length === 0) {
      return {
        hasDocuments: false,
        selectedDocuments: [],
        chunks: [],
        reason: 'No valid document IDs were selected.',
      };
    }
    docQuery._id = { $in: validIds };
  } else if (!allowUntrusted) {
    docQuery.classification = 'verified';
  }

  const selectedDocs = await DocumentModel.find(docQuery)
    .select('_id originalName classification pageCount verificationSummary')
    .lean();

  if (selectedDocs.length === 0) {
    return {
      hasDocuments: false,
      selectedDocuments: [],
      chunks: [],
      reason:
        Array.isArray(options.documentIds) && options.documentIds.length > 0
          ? 'None of the selected documents are indexed yet.'
          : 'No verified documents are available in the default trusted scope. Select documents or upload and verify documents first.',
    };
  }

  const topK = options.topK ?? domainConfig.ragDefaults.topK;
  const minScore = options.minScore ?? 0.18;

  let queryEmbedding = null;
  if (getGeminiConfig().apiKey && !options.keywordOnly) {
    try {
      queryEmbedding = await generateEmbedding(query, 'RETRIEVAL_QUERY');
    } catch (err) {
      logger.warn('Embedding generation failed; falling back to keyword hybrid retrieval', {
        error: err.message,
      });
    }
  }

  const rawResults = await searchHybridChunks({
    query,
    queryEmbedding,
    ownerId,
    documentIds: selectedDocs.map((d) => String(d._id)),
    allowUntrusted: true,
    isEvaluation,
    topK,
  });

  const docClassMap = new Map(selectedDocs.map((d) => [String(d._id), d.classification]));

  const filtered = rawResults.filter((item) => {
    if (typeof item.score !== 'number') return true;
    return item.score >= minScore || (item.keywordScore && item.keywordScore >= 0.2);
  });

  const chunks = filtered.map((item) => {
    const docId = String(item.documentId);
    const status = docClassMap.get(docId) || item.verificationStatus || 'unverified';
    return {
      chunkId: String(item._id),
      documentId: docId,
      documentName: item.documentName,
      chunkIndex: item.chunkIndex,
      pageNumber: item.pageNumber ?? null,
      verificationStatus: status,
      score: typeof item.score === 'number' ? Number(item.score.toFixed(4)) : null,
      content: item.content,
      originalPassage: item.originalPassage || item.content,
      excerpt:
        item.content.length > 280 ? `${item.content.slice(0, 280).trim()}...` : item.content,
    };
  });

  return {
    hasDocuments: true,
    selectedDocuments: selectedDocs.map((d) => ({
      documentId: String(d._id),
      originalName: d.originalName,
      classification: d.classification,
      pageCount: d.pageCount,
    })),
    chunks,
    reason:
      chunks.length === 0
        ? 'The requested information was not found in the selected documents.'
        : null,
  };
};
