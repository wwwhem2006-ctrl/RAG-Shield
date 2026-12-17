import { getGeminiClient, getGeminiConfig } from '../config/gemini.js';
import {
  buildRagSystemPrompt,
  buildRagUserPrompt,
  resolveResponseLanguage,
} from '../prompts/ragPrompt.js';
import { retrieveRelevantContext } from './retriever.js';

const NOT_FOUND_MESSAGES = {
  en: 'The requested information was not found in the selected documents.',
  ta: 'தேர்ந்தெடுக்கப்பட்ட ஆவணங்களில் கோரப்பட்ட தகவல் கிடைக்கவில்லை. (The requested information was not found in the selected documents.)',
  hi: 'चयनित दस्तावेज़ों में अनुरोधित जानकारी नहीं मिली। (The requested information was not found in the selected documents.)',
  te: 'ఎంచుకున్న పత్రాలలో అభ్యర్థించిన సమాచారం కనుగొనబడలేదు. (The requested information was not found in the selected documents.)',
  ml: 'തിരഞ്ഞെടുത്ത രേഖകളിൽ ആവശ്യപ്പെട്ട വിവരങ്ങൾ കണ്ടെത്താനായില്ല. (The requested information was not found in the selected documents.)',
  kn: 'ಆಯ್ಕೆ ಮಾಡಿದ ದಾಖಲೆಗಳಲ್ಲಿ ವಿನಂತಿಸಿದ ಮಾಹಿತಿಯು ಕಂಡುಬಂದಿಲ್ಲ. (The requested information was not found in the selected documents.)',
};

const validateSourcesAgainstChunks = (chunks) => {
  const seen = new Set();
  const validated = [];

  for (const chunk of chunks) {
    const key = `${chunk.documentId}:${chunk.chunkIndex}`;
    if (seen.has(key)) continue;
    seen.add(key);

    validated.push({
      documentId: chunk.documentId,
      documentName: chunk.documentName,
      chunkIndex: chunk.chunkIndex,
      pageNumber: chunk.pageNumber ?? null,
      verificationStatus: chunk.verificationStatus || 'unverified',
      score: chunk.score ?? null,
      excerpt: chunk.excerpt || chunk.content.slice(0, 280),
      originalPassage: chunk.originalPassage || chunk.content,
    });
  }

  return validated;
};

export const answerWithRag = async ({
  question,
  history = [],
  topK,
  minScore,
  documentIds = [],
  ownerId = 'workspace-admin',
  allowUntrusted = false,
  language = 'auto',
  isEvaluation = false,
  keywordOnly = false,
}) => {
  const targetLang = resolveResponseLanguage(language, question);
  const retrieval = await retrieveRelevantContext(question, {
    topK,
    minScore,
    documentIds,
    ownerId,
    allowUntrusted: allowUntrusted || (Array.isArray(documentIds) && documentIds.length > 0),
    isEvaluation,
    keywordOnly,
  });

  if (!retrieval.hasDocuments) {
    return {
      answer: retrieval.reason || NOT_FOUND_MESSAGES[targetLang] || NOT_FOUND_MESSAGES.en,
      sources: [],
      language: targetLang,
      foundRelevantContext: false,
      model: getGeminiConfig().model,
    };
  }

  if (retrieval.chunks.length === 0) {
    return {
      answer: NOT_FOUND_MESSAGES[targetLang] || NOT_FOUND_MESSAGES.en,
      sources: [],
      language: targetLang,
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
      parts: [{ text: buildRagUserPrompt(question, retrieval.chunks, targetLang) }],
    },
  ];

  const response = await ai.models.generateContent({
    model,
    contents,
    config: {
      systemInstruction: buildRagSystemPrompt(targetLang, retrieval.selectedDocuments),
      temperature: 0.15,
    },
  });

  const answer =
    response?.text?.trim() ||
    'The AI model returned an empty response while synthesizing the retrieved context.';

  const isRefusal = /not found in the selected documents/i.test(answer);
  const validatedSources = isRefusal ? [] : validateSourcesAgainstChunks(retrieval.chunks);

  return {
    answer,
    sources: validatedSources,
    language: targetLang,
    foundRelevantContext: !isRefusal && validatedSources.length > 0,
    model,
  };
};
