import { GoogleGenAI } from '@google/genai';
import dotenv from 'dotenv';
import { AppError } from '../middleware/errorMiddleware.js';

dotenv.config();

const VALID_EMBEDDING_DIMENSIONS = [768, 1536, 3072];

const parseEmbeddingDimension = () => {
  const raw = process.env.EMBEDDING_DIMENSION;
  if (!raw) return 768;
  const parsed = Number.parseInt(raw, 10);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return 768;
  }
  return parsed;
};

let cachedClient = null;
let cachedApiKey = null;

export const getGeminiConfig = () => {
  const apiKey = process.env.GEMINI_API_KEY?.trim() || '';
  const model = process.env.GEMINI_MODEL?.trim() || 'gemini-2.5-flash';
  const embeddingModel = process.env.GEMINI_EMBEDDING_MODEL?.trim() || 'gemini-embedding-001';
  const embeddingDimension = parseEmbeddingDimension();

  return {
    apiKey,
    model,
    embeddingModel,
    embeddingDimension,
    isValidDimension: VALID_EMBEDDING_DIMENSIONS.includes(embeddingDimension),
  };
};

export const getGeminiClient = () => {
  const { apiKey } = getGeminiConfig();
  if (!apiKey) {
    throw new AppError(
      'GEMINI_API_KEY is not configured. Set a valid Gemini API key in backend/.env.',
      503
    );
  }

  if (!cachedClient || cachedApiKey !== apiKey) {
    cachedClient = new GoogleGenAI({ apiKey });
    cachedApiKey = apiKey;
  }

  return cachedClient;
};

export const getGeminiStatus = () => {
  const { apiKey, model, embeddingModel, embeddingDimension, isValidDimension } = getGeminiConfig();
  return {
    configured: Boolean(apiKey),
    model,
    embeddingModel,
    embeddingDimension,
    supportedDimensions: VALID_EMBEDDING_DIMENSIONS,
    isValidDimension,
  };
};
