import { getGeminiClient, getGeminiConfig } from '../config/gemini.js';
import { buildRagSystemPrompt, buildRagUserPrompt } from '../prompts/ragPrompt.js';
import { retrieveRelevantContext } from './retriever.js';

export const answerWithRag = async ({ question, history = [], topK, documentIds }) => {
  const retrieval = await retrieveRelevantContext(question, { topK, documentIds });

  if (!retrieval.hasDocuments) {
    return {
      answer:
        'I cannot answer this from the knowledge base yet because no documents have been uploaded and indexed. Please upload a PDF or TXT document in the Knowledge Base page first.',
      sources: [],
      foundRelevantContext: false,
      model: getGeminiConfig().model,
    };
  }

  if (retrieval.chunks.length === 0) {
    return {
      answer:
        'Relevant information for your query is not available in the uploaded documents. Try rephrasing your question or uploading additional source documents.',
      sources: [],
      foundRelevantContext: false,
      model: getGeminiConfig().model,
    };
  }

  const ai = getGeminiClient();
  const { model } = getGeminiConfig();

  const contents = [
    ...history.slice(-6).map((msg) => ({
      role: msg.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: msg.content }],
    })),
    {
      role: 'user',
      parts: [{ text: buildRagUserPrompt(question, retrieval.chunks) }],
    },
  ];

  const response = await ai.models.generateContent({
    model,
    contents,
    config: {
      systemInstruction: buildRagSystemPrompt(),
      temperature: 0.2,
    },
  });

  const answer =
    response?.text?.trim() ||
    'The AI model returned an empty response while synthesizing the retrieved context.';

  return {
    answer,
    sources: retrieval.chunks.map((chunk) => ({
      documentId: chunk.documentId,
      documentName: chunk.documentName,
      chunkIndex: chunk.chunkIndex,
      pageNumber: chunk.pageNumber,
      score: chunk.score,
      excerpt: chunk.excerpt,
    })),
    foundRelevantContext: true,
    model,
  };
};
