import { Type } from '@google/genai';
import { retrieveRelevantContext } from '../rag/retriever.js';

export const searchTool = {
  name: 'knowledge_search',
  description:
    'Search uploaded knowledge base documents using semantic vector retrieval and return relevant excerpts with document names, chunk references, and page numbers.',
  requiresApproval: false,
  parameters: {
    type: Type.OBJECT,
    properties: {
      query: {
        type: Type.STRING,
        description: 'Semantic search query describing the information to retrieve.',
      },
      topK: {
        type: Type.INTEGER,
        description: 'Maximum number of chunks to retrieve (1 to 10).',
      },
    },
    required: ['query'],
  },
  validate(args) {
    if (!args || typeof args !== 'object') {
      return { valid: false, error: 'Arguments must be an object.' };
    }
    const query = typeof args.query === 'string' ? args.query.trim() : '';
    if (!query || query.length < 2) {
      return { valid: false, error: 'Argument "query" must be a non-empty string.' };
    }
    if (query.length > 500) {
      return { valid: false, error: 'Argument "query" must not exceed 500 characters.' };
    }

    let topK = 5;
    if (args.topK !== undefined) {
      const parsed = Number(args.topK);
      if (!Number.isInteger(parsed) || parsed < 1 || parsed > 10) {
        return { valid: false, error: 'Argument "topK" must be an integer between 1 and 10.' };
      }
      topK = parsed;
    }

    return { valid: true, sanitizedArgs: { query, topK } };
  },
  async execute(args, context = {}) {
    const retrieval = await retrieveRelevantContext(args.query, {
      topK: args.topK,
      ownerId: context.ownerId || 'workspace-admin',
      documentIds: context.documentIds,
      allowUntrusted: Boolean(context.documentIds?.length),
    });
    if (!retrieval.hasDocuments || retrieval.chunks.length === 0) {
      return {
        success: true,
        data: {
          found: false,
          message: retrieval.reason,
          results: [],
        },
        error: null,
      };
    }

    return {
      success: true,
      data: {
        found: true,
        count: retrieval.chunks.length,
        results: retrieval.chunks.map((c) => ({
          documentId: c.documentId,
          documentName: c.documentName,
          chunkIndex: c.chunkIndex,
          pageNumber: c.pageNumber,
          verificationStatus: c.verificationStatus,
          score: c.score,
          content: c.content,
          originalPassage: c.originalPassage,
          excerpt: c.excerpt,
        })),
      },
      error: null,
    };
  },
};
