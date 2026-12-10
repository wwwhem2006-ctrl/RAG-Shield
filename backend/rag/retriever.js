import { DocumentModel } from '../models/Document.js';
import { domainConfig } from '../config/domain.js';
import { generateEmbedding } from './embeddings.js';
import { searchSimilarChunks } from './vectorStore.js';

export const retrieveRelevantContext = async (query, options = {}) => {
  const indexedCount = await DocumentModel.countDocuments({ status: 'indexed' });
  if (indexedCount === 0) {
    return {
      hasDocuments: false,
      chunks: [],
      reason: 'No indexed documents are currently available in the knowledge base.',
    };
  }

  const topK = options.topK ?? domainConfig.ragDefaults.topK;
  const minScore = options.minScore ?? domainConfig.ragDefaults.minSimilarityScore;

  const queryEmbedding = await generateEmbedding(query, 'RETRIEVAL_QUERY');
  const rawResults = await searchSimilarChunks(queryEmbedding, {
    topK,
    documentIds: options.documentIds,
  });

  const filtered = rawResults.filter((item) => {
    if (typeof item.score !== 'number') return true;
    return item.score >= minScore;
  });

  const chunks = filtered.map((item) => ({
    chunkId: String(item._id),
    documentId: String(item.documentId),
    documentName: item.documentName,
    chunkIndex: item.chunkIndex,
    pageNumber: item.pageNumber ?? null,
    score: typeof item.score === 'number' ? Number(item.score.toFixed(4)) : null,
    content: item.content,
    excerpt:
      item.content.length > 260 ? `${item.content.slice(0, 260).trim()}...` : item.content,
  }));

  return {
    hasDocuments: true,
    chunks,
    reason:
      chunks.length === 0
        ? 'No sufficiently relevant document chunks matched your query.'
        : null,
  };
};
