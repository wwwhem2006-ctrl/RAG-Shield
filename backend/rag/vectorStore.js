import mongoose from 'mongoose';
import { DocumentChunk } from '../models/DocumentChunk.js';
import { domainConfig } from '../config/domain.js';
import { AppError } from '../middleware/errorMiddleware.js';

export const storeDocumentChunks = async ({
  documentId,
  documentName,
  chunks,
  embeddings,
  embeddingModel,
  embeddingDimension,
}) => {
  if (chunks.length !== embeddings.length) {
    throw new AppError('Chunk count does not match generated embedding count.', 500);
  }

  const docs = chunks.map((chunk, idx) => ({
    documentId,
    documentName,
    chunkIndex: chunk.chunkIndex,
    pageNumber: chunk.pageNumber,
    content: chunk.content,
    charCount: chunk.charCount,
    embedding: embeddings[idx],
    embeddingModel,
    embeddingDimension,
  }));

  await DocumentChunk.insertMany(docs, { ordered: true });
  return docs.length;
};

export const deleteDocumentChunks = async (documentId) => {
  const result = await DocumentChunk.deleteMany({ documentId });
  return result.deletedCount || 0;
};

export const searchSimilarChunks = async (queryEmbedding, options = {}) => {
  const topK = options.topK ?? domainConfig.ragDefaults.topK;
  const indexName = domainConfig.ragDefaults.vectorIndexName;

  let filter;
  if (Array.isArray(options.documentIds) && options.documentIds.length > 0) {
    const validIds = options.documentIds
      .filter((id) => mongoose.Types.ObjectId.isValid(id))
      .map((id) => new mongoose.Types.ObjectId(id));

    if (validIds.length > 0) {
      filter = { documentId: { $in: validIds } };
    }
  }

  const pipeline = [
    {
      $vectorSearch: {
        index: indexName,
        path: 'embedding',
        queryVector: queryEmbedding,
        numCandidates: Math.max(topK * 12, 60),
        limit: topK,
        ...(filter ? { filter } : {}),
      },
    },
    {
      $project: {
        _id: 1,
        documentId: 1,
        documentName: 1,
        chunkIndex: 1,
        pageNumber: 1,
        content: 1,
        charCount: 1,
        score: { $meta: 'vectorSearchScore' },
      },
    },
  ];

  try {
    return await DocumentChunk.aggregate(pipeline);
  } catch (error) {
    const message = error.message || '';
    if (
      message.includes('$vectorSearch') ||
      message.includes('index') ||
      error.code === 291 ||
      error.code === 40324
    ) {
      throw new AppError(
        `MongoDB Atlas Vector Search failed for index "${indexName}" on collection "documentchunks". Ensure you are connected to MongoDB Atlas and have created the vector search index with matching numDimensions (${queryEmbedding.length}). Details: ${message}`,
        503
      );
    }
    throw error;
  }
};
