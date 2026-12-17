import mongoose from 'mongoose';
import { Agent } from '../models/Agent.js';
import { Conversation } from '../models/Conversation.js';
import { ExecutionLog } from '../models/ExecutionLog.js';
import { isDbConnected } from '../config/db.js';
import { AGENT_TEMPLATES } from '../agents/agentTemplates.js';
import { executeAgent, resolveAgentApproval } from '../agents/agentEngine.js';
import { listRegisteredTools } from '../tools/toolRegistry.js';
import { AppError } from '../middleware/errorMiddleware.js';

export const listAgents = async (_req, res, next) => {
  try {
    const tools = listRegisteredTools();
    let agents = AGENT_TEMPLATES;

    if (isDbConnected()) {
      const dbAgents = await Agent.find({ isActive: true }).sort({ createdAt: 1 }).lean();
      if (dbAgents.length > 0) {
        agents = dbAgents;
      }
    }

    return res.status(200).json({
      success: true,
      agents,
      tools,
    });
  } catch (error) {
    return next(error);
  }
};

export const runAgentEndpoint = async (req, res, next) => {
  try {
    const agentId =
      typeof req.body?.agentId === 'string' && req.body.agentId.trim()
        ? req.body.agentId.trim()
        : 'research-agent';
    const userRequest =
      typeof req.body?.userRequest === 'string' ? req.body.userRequest.trim() : '';

    if (!userRequest) {
      throw new AppError('Field "userRequest" is required.', 400);
    }

    const ownerId = req.user?.id || 'workspace-admin';
    const documentIds = Array.isArray(req.body?.documentIds) ? req.body.documentIds : [];

    const result = await executeAgent({
      agentId,
      userRequest,
      ownerId,
      documentIds,
    });

    return res.status(200).json({
      success: true,
      execution: result,
    });
  } catch (error) {
    return next(error);
  }
};

export const approveAgentAction = async (req, res, next) => {
  try {
    const { executionLogId, approvalId, approved } = req.body || {};

    if (!mongoose.Types.ObjectId.isValid(executionLogId)) {
      throw new AppError('Valid "executionLogId" is required.', 400);
    }
    if (typeof approvalId !== 'string' || !approvalId.trim()) {
      throw new AppError('Valid "approvalId" is required.', 400);
    }
    if (typeof approved !== 'boolean') {
      throw new AppError('Boolean "approved" field is required.', 400);
    }

    const result = await resolveAgentApproval({
      executionLogId,
      approvalId: approvalId.trim(),
      approved,
    });

    // If this agent run originated from a chat conversation, sync the resolution into the conversation
    const updatedLog = await ExecutionLog.findById(executionLogId).lean();
    const conversationId = updatedLog?.pendingApproval?.conversationId;
    if (conversationId && mongoose.Types.ObjectId.isValid(conversationId)) {
      const conversation = await Conversation.findById(conversationId);
      if (conversation) {
        for (const msg of conversation.messages) {
          if (
            msg.pendingApproval &&
            msg.pendingApproval.approvalId === approvalId.trim()
          ) {
            msg.pendingApproval = {
              ...msg.pendingApproval,
              status: approved ? 'executed' : 'rejected',
            };
          }
        }
        conversation.messages.push({
          role: 'assistant',
          content: result.answer,
          mode: 'agent',
          sources: result.sources || [],
          agentRunId: executionLogId,
          pendingApproval: null,
        });
        await conversation.save();
      }
    }

    return res.status(200).json({
      success: true,
      execution: result,
    });
  } catch (error) {
    return next(error);
  }
};

export const listExecutionLogs = async (req, res, next) => {
  try {
    const ownerId = req.user?.id || 'workspace-admin';
    const limit = Math.min(Number.parseInt(req.query.limit, 10) || 50, 100);
    const logs = await ExecutionLog.find({ ownerId }).sort({ createdAt: -1 }).limit(limit).lean();

    const sanitizedLogs = logs.map((log) => ({
      ...log,
      pendingApproval: log.pendingApproval
        ? {
            approvalId: log.pendingApproval.approvalId,
            toolName: log.pendingApproval.toolName,
            arguments: log.pendingApproval.validatedArgs,
            status: log.pendingApproval.status,
            requestedAt: log.pendingApproval.requestedAt,
            resolvedAt: log.pendingApproval.resolvedAt,
          }
        : null,
    }));

    return res.status(200).json({
      success: true,
      logs: sanitizedLogs,
    });
  } catch (error) {
    return next(error);
  }
};
