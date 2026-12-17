import mongoose from 'mongoose';
import { DocumentChunk } from '../models/DocumentChunk.js';
import { assertDatabaseIsolation } from '../config/db.js';
import { domainConfig } from '../config/domain.js';
import { AppError } from '../middleware/errorMiddleware.js';
import { logger } from '../utils/logger.js';

const cosineSimilarity = (a, b) => {
  if (!Array.isArray(a) || !Array.isArray(b) || a.length !== b.length || a.length === 0) {
    return 0;
  }
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i += 1) {
    dot += a[i] * b[i];
    normA += a[i] * a[i];
    normB += b[i] * b[i];
  }
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
};

const STOP_WORDS = new Set([
  'the', 'is', 'at', 'which', 'on', 'a', 'an', 'and', 'or', 'of', 'to', 'in',
  'for', 'with', 'what', 'when', 'where', 'who', 'how', 'are', 'was', 'were',
  'can', 'does', 'did', 'be', 'by', 'from', 'as', 'that', 'this', 'it', 'may',
  'must', 'shall', 'should', 'will', 'under', 'according', 'between',
]);

export const tokenizeForSearch = (text) =>
  String(text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s%$.:-]/gu, ' ')
    .split(/\s+/)
    .map((t) => t.replace(/^[.:-]+|[.:-]+$/g, ''))
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));

export const computeIdfKeywordScores = (query, docs) => {
  const queryTokens = Array.from(new Set(tokenizeForSearch(query)));
  if (queryTokens.length === 0 || docs.length === 0) {
    return docs.map(() => 0);
  }

  const docTokenSets = docs.map((d) => new Set(tokenizeForSearch(d.content)));
  const totalDocs = docs.length;

  const idfWeights = queryTokens.map((qt) => {
    let df = 0;
    for (const set of docTokenSets) {
      if (set.has(qt)) df += 1;
    }
    if (df === 0) return 0;
    return Math.log(1 + (totalDocs - df + 0.5) / (df + 0.5));
  });

  const maxPossibleWeight = queryTokens.reduce((sum, qt, idx) => {
    // Expected weight if a token exists at least once; missing tokens still penalize the denominator
    const w = idfWeights[idx] || Math.log(1 + totalDocs);
    return sum + w;
  }, 0);

  if (maxPossibleWeight === 0) return docs.map(() => 0);

  return docTokenSets.map((tokenSet) => {
    let matchedWeight = 0;
    for (let i = 0; i < queryTokens.length; i += 1) {
      if (tokenSet.has(queryTokens[i])) {
        matchedWeight += idfWeights[i];
      }
    }
    return matchedWeight / maxPossibleWeight;
  });
};

export const storeDocumentChunks = async ({
  ownerId = 'workspace-admin',
  documentId,
  documentName,
  verificationStatus = 'pending',
  isEvaluation = false,
  chunks,
  embeddings,
  embeddingModel,
  embeddingDimension,
}) => {
  assertDatabaseIsolation();

  if (chunks.length !== embeddings.length) {
    throw new AppError('Chunk count does not match generated embedding count.', 500);
  }

  const docs = chunks.map((chunk, idx) => ({
    ownerId,
    documentId,
    documentName,
    chunkIndex: chunk.chunkIndex,
    pageNumber: chunk.pageNumber,
    content: chunk.content,
    originalPassage: chunk.content,
    verificationStatus,
    charCount: chunk.charCount,
    embedding: embeddings[idx],
    embeddingModel,
    embeddingDimension,
    isEvaluation,
  }));

  await DocumentChunk.insertMany(docs, { ordered: true });
  return docs.length;
};

export const deleteDocumentChunks = async (documentId) => {
  assertDatabaseIsolation();
  const result = await DocumentChunk.deleteMany({ documentId });
  return result.deletedCount || 0;
};

const buildChunkScopeFilter = ({
  ownerId,
  documentIds,
  allowUntrusted = false,
  isEvaluation = false,
}) => {
  const filter = {
    ownerId,
    isEvaluation: Boolean(isEvaluation),
  };

  if (Array.isArray(documentIds) && documentIds.length > 0) {
    const validIds = documentIds
      .filter((id) => mongoose.Types.ObjectId.isValid(id))
      .map((id) => new mongoose.Types.ObjectId(id));
    if (validIds.length > 0) {
      filter.documentId = { $in: validIds };
    }
  } else if (!allowUntrusted) {
    // Keep unverified & suspicious documents outside the default trusted retrieval scope
    filter.verificationStatus = 'verified';
  }

  return filter;
};

/**
 * Performs hybrid retrieval combining Atlas $vectorSearch (or cosine fallback)
 * with lexical keyword scoring across the authorized document scope.
 */
export const searchHybridChunks = async ({
  query,
  queryEmbedding = null,
  ownerId = 'workspace-admin',
  documentIds = [],
  allowUntrusted = false,
  isEvaluation = false,
  topK = domainConfig.ragDefaults.topK,
}) => {
  const indexName = domainConfig.ragDefaults.vectorIndexName;
  const scopeFilter = buildChunkScopeFilter({
    ownerId,
    documentIds,
    allowUntrusted,
    isEvaluation,
  });

  const queryTokens = Array.from(new Set(tokenizeForSearch(query)));
  const candidateMap = new Map();

  // 1. Try MongoDB Atlas $vectorSearch if queryEmbedding is provided
  if (Array.isArray(queryEmbedding) && queryEmbedding.length > 0) {
    const vectorFilter = { ownerId: scopeFilter.ownerId };
    if (scopeFilter.documentId) vectorFilter.documentId = scopeFilter.documentId;
    if (scopeFilter.verificationStatus) vectorFilter.verificationStatus = scopeFilter.verificationStatus;
    if (scopeFilter.isEvaluation !== undefined) vectorFilter.isEvaluation = scopeFilter.isEvaluation;

    const pipeline = [
      {
        $vectorSearch: {
          index: indexName,
          path: 'embedding',
          queryVector: queryEmbedding,
          numCandidates: Math.max(topK * 14, 70),
          limit: Math.max(topK * 2, 10),
          filter: vectorFilter,
        },
      },
      {
        $project: {
          _id: 1,
          documentId: 1,
          documentName: 1,
          chunkIndex: 1,
          pageNumber: 1,
          verificationStatus: 1,
          originalPassage: 1,
          content: 1,
          charCount: 1,
          vectorScore: { $meta: 'vectorSearchScore' },
        },
      },
    ];

    try {
      const vecRows = await DocumentChunk.aggregate(pipeline);
      for (const row of vecRows) {
        candidateMap.set(String(row._id), {
          ...row,
          vectorScore: typeof row.vectorScore === 'number' ? row.vectorScore : 0,
        });
      }
    } catch (err) {
      logger.debug('Atlas $vectorSearch unavailable or filter not indexed; using local hybrid cosine+keyword fallback', {
        error: err.message,
      });
    }
  }

  // 2. Keyword & cosine fallback / hybrid enrichment within the scoped chunks
  const selectFields =
    Array.isArray(queryEmbedding) && queryEmbedding.length > 0
      ? '_id documentId documentName chunkIndex pageNumber verificationStatus originalPassage content charCount embedding'
      : '_id documentId documentName chunkIndex pageNumber verificationStatus originalPassage content charCount';

  const scopedChunks = await DocumentChunk.find(scopeFilter)
    .select(selectFields)
    .limit(10000)
    .lean();

  const idfScores = computeIdfKeywordScores(query, scopedChunks);

  for (let idx = 0; idx < scopedChunks.length; idx += 1) {
    const chunk = scopedChunks[idx];
    const idStr = String(chunk._id);
    const existing = candidateMap.get(idStr);
    const keywordScore = idfScores[idx] ?? 0;

    let vectorScore = existing?.vectorScore ?? 0;
    if (!existing && Array.isArray(queryEmbedding) && queryEmbedding.length > 0 && Array.isArray(chunk.embedding) && chunk.embedding.length === queryEmbedding.length) {
      vectorScore = Math.max(0, cosineSimilarity(queryEmbedding, chunk.embedding));
    }

    const hybridScore =
      Array.isArray(queryEmbedding) && queryEmbedding.length > 0
        ? vectorScore * 0.72 + keywordScore * 0.28
        : keywordScore;

    candidateMap.set(idStr, {
      _id: chunk._id,
      documentId: chunk.documentId,
      documentName: chunk.documentName,
      chunkIndex: chunk.chunkIndex,
      pageNumber: chunk.pageNumber ?? null,
      verificationStatus: chunk.verificationStatus || 'unverified',
      originalPassage: chunk.originalPassage || chunk.content,
      content: chunk.content,
      charCount: chunk.charCount,
      vectorScore,
      keywordScore,
      score: hybridScore,
    });
  }

  // Normalize scores for any vector-only entries not in the scanned set
  const ranked = Array.from(candidateMap.values())
    .map((item) => {
      let kw = item.keywordScore;
      if (kw === undefined) {
        const docSet = new Set(tokenizeForSearch(item.content));
        const matched = queryTokens.filter((t) => docSet.has(t)).length;
        kw = queryTokens.length > 0 ? matched / queryTokens.length : 0;
      }
      const vec = item.vectorScore ?? 0;
      const combined =
        Array.isArray(queryEmbedding) && queryEmbedding.length > 0
          ? vec * 0.72 + kw * 0.28
          : kw;
      return {
        ...item,
        keywordScore: kw,
        score: item.score ?? combined,
      };
    })
    .sort((a, b) => b.score - a.score);

  // Ensure multi-document representation when multiple documents are selected
  if (Array.isArray(documentIds) && documentIds.length > 1) {
    const perDocSelected = [];
    const perDocCounts = new Map();
    const maxPerDoc = Math.max(2, Math.ceil(topK / documentIds.length) + 1);

    for (const item of ranked) {
      const docKey = String(item.documentId);
      const count = perDocCounts.get(docKey) || 0;
      if (count < maxPerDoc) {
        perDocSelected.push(item);
        perDocCounts.set(docKey, count + 1);
      }
      if (perDocSelected.length >= topK) break;
    }
    return perDocSelected;
  }

  return ranked.slice(0, topK);
};
