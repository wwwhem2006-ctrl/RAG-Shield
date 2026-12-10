import { getGeminiClient, getGeminiConfig } from '../config/gemini.js';
import { AppError } from '../middleware/errorMiddleware.js';

const BATCH_SIZE = 20;

export const generateEmbedding = async (text, taskType = 'RETRIEVAL_DOCUMENT') => {
  const cleanText = String(text || '').trim();
  if (!cleanText) {
    throw new AppError('Cannot generate embedding for empty text.', 400);
  }

  const ai = getGeminiClient();
  const { embeddingModel, embeddingDimension } = getGeminiConfig();

  const response = await ai.models.embedContent({
    model: embeddingModel,
    contents: cleanText,
    config: {
      outputDimensionality: embeddingDimension,
      taskType,
    },
  });

  const vector = response?.embeddings?.[0]?.values;
  if (!Array.isArray(vector) || vector.length !== embeddingDimension) {
    throw new AppError(
      `Embedding dimension mismatch: expected ${embeddingDimension}, received ${vector?.length ?? 0}. Check GEMINI_EMBEDDING_MODEL and EMBEDDING_DIMENSION.`,
      500
    );
  }

  return vector;
};

export const generateEmbeddingsBatch = async (texts, taskType = 'RETRIEVAL_DOCUMENT') => {
  if (!Array.isArray(texts) || texts.length === 0) {
    return [];
  }

  const ai = getGeminiClient();
  const { embeddingModel, embeddingDimension } = getGeminiConfig();
  const allVectors = [];

  for (let i = 0; i < texts.length; i += BATCH_SIZE) {
    const batch = texts.slice(i, i + BATCH_SIZE).map((t) => String(t || '').trim());
    const response = await ai.models.embedContent({
      model: embeddingModel,
      contents: batch,
      config: {
        outputDimensionality: embeddingDimension,
        taskType,
      },
    });

    const embeddings = response?.embeddings;
    if (!Array.isArray(embeddings) || embeddings.length !== batch.length) {
      throw new AppError(
        `Batch embedding failed: expected ${batch.length} vectors, received ${embeddings?.length ?? 0}.`,
        500
      );
    }

    for (const item of embeddings) {
      if (!Array.isArray(item.values) || item.values.length !== embeddingDimension) {
        throw new AppError(
          `Embedding dimension mismatch: expected ${embeddingDimension}, received ${item.values?.length ?? 0}.`,
          500
        );
      }
      allVectors.push(item.values);
    }
  }

  return allVectors;
};
