import mongoose from 'mongoose';
import { Conversation } from '../models/Conversation.js';
import { getGeminiClient, getGeminiConfig } from '../config/gemini.js';
import { buildSystemPrompt } from '../prompts/systemPrompt.js';
import { answerWithRag } from '../rag/ragEngine.js';
import { executeAgent } from '../agents/agentEngine.js';
import { AppError } from '../middleware/errorMiddleware.js';

const VALID_MODES = new Set(['general', 'rag', 'agent']);

const runGeneralChat = async ({ message, history }) => {
  const ai = getGeminiClient();
  const { model } = getGeminiConfig();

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
      systemInstruction: buildSystemPrompt(),
      temperature: 0.4,
    },
  });

  const answer =
    response?.text?.trim() ||
    'The model returned an empty response. Please try again.';

  return {
    answer,
    sources: [],
    model,
  };
};

export const sendChatMessage = async (req, res, next) => {
  try {
    const rawMessage = req.body?.message;
    const message = typeof rawMessage === 'string' ? rawMessage.trim() : '';
    const mode = typeof req.body?.mode === 'string' ? req.body.mode.trim() : 'general';
    const agentId =
      typeof req.body?.agentId === 'string' && req.body.agentId.trim()
        ? req.body.agentId.trim()
        : 'research-agent';
    const conversationId = req.body?.conversationId || null;

    if (!message) {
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
      conversation = await Conversation.findById(conversationId);
      if (!conversation) {
        throw new AppError('Conversation not found.', 404);
      }
    } else {
      const titlePreview =
        message.length > 52 ? `${message.slice(0, 52).trim()}...` : message;
      conversation = await Conversation.create({
        title: titlePreview,
        mode,
        agentId: mode === 'agent' ? agentId : null,
        messages: [],
      });
    }

    const priorHistory = conversation.messages.map((m) => ({
      role: m.role,
      content: m.content,
    }));

    conversation.mode = mode;
    if (mode === 'agent') {
      conversation.agentId = agentId;
    }
    conversation.messages.push({
      role: 'user',
      content: message,
      mode,
    });

    let assistantPayload;
    if (mode === 'general') {
      const result = await runGeneralChat({ message, history: priorHistory });
      assistantPayload = {
        role: 'assistant',
        content: result.answer,
        mode,
        sources: [],
      };
    } else if (mode === 'rag') {
      const result = await answerWithRag({
        question: message,
        history: priorHistory,
      });
      assistantPayload = {
        role: 'assistant',
        content: result.answer,
        mode,
        sources: result.sources || [],
      };
    } else {
      const result = await executeAgent({
        agentId,
        userRequest: message,
        history: priorHistory,
        conversationId: String(conversation._id),
      });
      assistantPayload = {
        role: 'assistant',
        content: result.answer,
        mode,
        sources: result.sources || [],
        agentRunId: result.executionLogId,
        pendingApproval: result.pendingApproval || null,
      };
    }

    conversation.messages.push(assistantPayload);
    await conversation.save();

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

export const listConversations = async (_req, res, next) => {
  try {
    const conversations = await Conversation.find()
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

    const deleted = await Conversation.findByIdAndDelete(id);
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
