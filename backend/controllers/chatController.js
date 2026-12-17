import mongoose from 'mongoose';
import { Conversation } from '../models/Conversation.js';
import { DocumentModel } from '../models/Document.js';
import { assertDatabaseIsolation } from '../config/db.js';
import { getGeminiClient, getGeminiConfig } from '../config/gemini.js';
import { buildSystemPrompt } from '../prompts/systemPrompt.js';
import { resolveResponseLanguage } from '../prompts/ragPrompt.js';
import { answerWithRag } from '../rag/ragEngine.js';
import { executeAgent } from '../agents/agentEngine.js';
import { AppError } from '../middleware/errorMiddleware.js';
import { recordAuditEvent } from '../utils/auditLogger.js';

const VALID_MODES = new Set(['general', 'rag', 'agent']);
const VALID_LANGUAGES = new Set(['auto', 'en', 'ta', 'hi', 'te', 'ml', 'kn']);

const runGeneralChat = async ({ message, history, language }) => {
  const ai = getGeminiClient();
  const { model } = getGeminiConfig();
  const targetLang = resolveResponseLanguage(language, message);

  const contents = [
    ...history.slice(-10).map((msg) => ({
      role: msg.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: msg.content }],
    })),
    {
      role: 'user',
      parts: [{ text: message }],
    },
  ];

  const response = await ai.models.generateContent({
    model,
    contents,
    config: {
      systemInstruction: `${buildSystemPrompt()}\nRespond in language code "${targetLang}".`,
      temperature: 0.4,
    },
  });

  const answer =
    response?.text?.trim() ||
    'The model returned an empty response. Please try again.';

  return {
    answer,
    sources: [],
    language: targetLang,
    model,
  };
};

export const sendChatMessage = async (req, res, next) => {
  try {
    assertDatabaseIsolation();
    const ownerId = req.user?.id || 'workspace-admin';

    const rawMessage = req.body?.message;
    const message = typeof rawMessage === 'string' ? rawMessage.trim() : '';
    const mode = typeof req.body?.mode === 'string' ? req.body.mode.trim() : 'rag';
    const language =
      typeof req.body?.language === 'string' && VALID_LANGUAGES.has(req.body.language)
        ? req.body.language
        : 'auto';
    const agentId =
      typeof req.body?.agentId === 'string' && req.body.agentId.trim()
        ? req.body.agentId.trim()
        : 'research-agent';
    const conversationId = req.body?.conversationId || null;
    const rawDocIds = Array.isArray(req.body?.selectedDocumentIds)
      ? req.body.selectedDocumentIds
      : null;
    const acknowledgedRiskWarning = Boolean(req.body?.acknowledgedRiskWarning);
    const regenerate = Boolean(req.body?.regenerate);

    if (!message && !regenerate) {
      throw new AppError('Message cannot be empty.', 400);
    }
    if (message.length > 8000) {
      throw new AppError('Message exceeds maximum length of 8000 characters.', 400);
    }
    if (!VALID_MODES.has(mode)) {
      throw new AppError('Invalid chat mode. Use "general", "rag", or "agent".', 400);
    }

    let conversation = null;
    if (conversationId) {
      if (!mongoose.Types.ObjectId.isValid(conversationId)) {
        throw new AppError('Invalid conversationId.', 400);
      }
      conversation = await Conversation.findOne({ _id: conversationId, ownerId });
      if (!conversation) {
        throw new AppError('Conversation not found.', 404);
      }
    }

    const activeDocIds =
      rawDocIds !== null
        ? rawDocIds.filter((id) => mongoose.Types.ObjectId.isValid(id))
        : conversation?.selectedDocumentIds || [];

    // Verify ownership of selected documents & enforce risk warning acknowledgment for unverified/suspicious
    let selectedDocs = [];
    if (activeDocIds.length > 0) {
      selectedDocs = await DocumentModel.find({
        _id: { $in: activeDocIds.map((id) => new mongoose.Types.ObjectId(id)) },
        ownerId,
        isEvaluation: { $ne: true },
      })
        .select('_id originalName classification')
        .lean();

      const hasUntrusted = selectedDocs.some(
        (d) => d.classification === 'unverified' || d.classification === 'suspicious'
      );
      const isAcknowledged =
        acknowledgedRiskWarning || Boolean(conversation?.acknowledgedRiskWarning);

      if (hasUntrusted && !isAcknowledged && mode !== 'general') {
        throw new AppError(
          'Warning: Selected documents contain unverified or potentially manipulated information. Please acknowledge the warning before continuing.',
          400
        );
      }
    }

    let userPromptText = message;
    if (regenerate && conversation) {
      // Drop the last assistant reply if regenerating, and reuse the preceding user prompt
      if (
        conversation.messages.length > 0 &&
        conversation.messages[conversation.messages.length - 1].role === 'assistant'
      ) {
        conversation.messages.pop();
      }
      const lastUserMsg = [...conversation.messages].reverse().find((m) => m.role === 'user');
      if (!lastUserMsg) {
        throw new AppError('No previous user question found to regenerate.', 400);
      }
      userPromptText = lastUserMsg.content;
    } else if (!conversation) {
      const titlePreview =
        userPromptText.length > 52 ? `${userPromptText.slice(0, 52).trim()}...` : userPromptText;
      conversation = await Conversation.create({
        ownerId,
        title: titlePreview,
        mode,
        agentId: mode === 'agent' ? agentId : null,
        selectedDocumentIds: selectedDocs.map((d) => String(d._id)),
        language,
        acknowledgedRiskWarning,
        messages: [],
        isEvaluation: false,
      });
    }

    const priorHistory = conversation.messages
      .slice(0, regenerate ? -1 : undefined)
      .map((m) => ({
        role: m.role,
        content: m.content,
      }));

    conversation.mode = mode;
    conversation.language = language;
    if (rawDocIds !== null) {
      conversation.selectedDocumentIds = selectedDocs.map((d) => String(d._id));
    }
    if (acknowledgedRiskWarning) {
      conversation.acknowledgedRiskWarning = true;
    }
    if (mode === 'agent') {
      conversation.agentId = agentId;
    }

    if (!regenerate) {
      conversation.messages.push({
        role: 'user',
        content: userPromptText,
        mode,
        language: resolveResponseLanguage(language, userPromptText),
      });
    }

    let assistantPayload;
    if (mode === 'general') {
      const result = await runGeneralChat({
        message: userPromptText,
        history: priorHistory,
        language,
      });
      assistantPayload = {
        role: 'assistant',
        content: result.answer,
        mode,
        language: result.language,
        sources: [],
      };
    } else if (mode === 'rag') {
      const result = await answerWithRag({
        question: userPromptText,
        history: priorHistory,
        documentIds: conversation.selectedDocumentIds,
        ownerId,
        allowUntrusted: conversation.acknowledgedRiskWarning,
        language,
      });
      assistantPayload = {
        role: 'assistant',
        content: result.answer,
        mode,
        language: result.language,
        sources: result.sources || [],
      };
    } else {
      const result = await executeAgent({
        agentId,
        userRequest: userPromptText,
        history: priorHistory,
        conversationId: String(conversation._id),
        ownerId,
        documentIds: conversation.selectedDocumentIds,
      });
      assistantPayload = {
        role: 'assistant',
        content: result.answer,
        mode,
        language: resolveResponseLanguage(language, userPromptText),
        sources: result.sources || [],
        agentRunId: result.executionLogId,
        pendingApproval: result.pendingApproval || null,
      };
    }

    conversation.messages.push(assistantPayload);
    await conversation.save();

    await recordAuditEvent({
      ownerId,
      action: 'chat_message_processed',
      details: {
        conversationId: String(conversation._id),
        mode,
        selectedDocsCount: conversation.selectedDocumentIds.length,
        language: assistantPayload.language,
      },
      ipAddress: req.ip,
    });

    const savedAssistantMessage =
      conversation.messages[conversation.messages.length - 1];

    return res.status(200).json({
      success: true,
      conversationId: String(conversation._id),
      conversation,
      reply: savedAssistantMessage,
    });
  } catch (error) {
    return next(error);
  }
};

export const listConversations = async (req, res, next) => {
  try {
    const ownerId = req.user?.id || 'workspace-admin';
    const conversations = await Conversation.find({
      ownerId,
      isEvaluation: { $ne: true },
    })
      .sort({ updatedAt: -1 })
      .limit(50)
      .lean();

    return res.status(200).json({
      success: true,
      conversations,
    });
  } catch (error) {
    return next(error);
  }
};

export const deleteConversation = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid conversation ID.', 400);
    }

    const ownerId = req.user?.id || 'workspace-admin';
    const deleted = await Conversation.findOneAndDelete({ _id: id, ownerId });
    if (!deleted) {
      throw new AppError('Conversation not found.', 404);
    }

    return res.status(200).json({
      success: true,
      message: 'Conversation deleted.',
      deletedConversationId: id,
    });
  } catch (error) {
    return next(error);
  }
};

export const clearAllConversations = async (req, res, next) => {
  try {
    assertDatabaseIsolation();
    const ownerId = req.user?.id || 'workspace-admin';
    const result = await Conversation.deleteMany({
      ownerId,
      isEvaluation: { $ne: true },
    });

    return res.status(200).json({
      success: true,
      deletedCount: result.deletedCount || 0,
      message: 'Cleared all conversation history.',
    });
  } catch (error) {
    return next(error);
  }
};
