import { DocumentModel } from '../models/Document.js';
import { DocumentChunk } from '../models/DocumentChunk.js';
import { Conversation } from '../models/Conversation.js';
import { ExecutionLog } from '../models/ExecutionLog.js';
import { Task } from '../models/Task.js';
import { getDbStatus, isDbConnected } from '../config/db.js';
import { getGeminiStatus } from '../config/gemini.js';
import { domainConfig } from '../config/domain.js';
import { listRegisteredTools } from '../tools/toolRegistry.js';

export const getHealth = (_req, res) => {
  const db = getDbStatus();
  const gemini = getGeminiStatus();

  res.status(200).json({
    success: true,
    status: 'ok',
    service: domainConfig.appName,
    domain: domainConfig.domainName,
    timestamp: new Date().toISOString(),
    database: db,
    gemini,
  });
};

export const getDashboardStats = async (_req, res, next) => {
  try {
    const db = getDbStatus();
    const gemini = getGeminiStatus();

    if (!isDbConnected()) {
      return res.status(200).json({
        success: true,
        stats: {
          totalDocuments: 0,
          indexedDocuments: 0,
          totalChunks: 0,
          totalConversations: 0,
          totalAgentExecutions: 0,
          completedTasks: 0,
          pendingTasks: 0,
        },
        recentActivities: [],
        connectionStatus: {
          database: db,
          gemini,
        },
      });
    }

    const [
      totalDocuments,
      indexedDocuments,
      totalChunks,
      totalConversations,
      totalAgentExecutions,
      completedTasks,
      pendingTasks,
      recentDocs,
      recentLogs,
      recentTasks,
    ] = await Promise.all([
      DocumentModel.countDocuments(),
      DocumentModel.countDocuments({ status: 'indexed' }),
      DocumentChunk.countDocuments(),
      Conversation.countDocuments(),
      ExecutionLog.countDocuments(),
      Task.countDocuments({ status: 'completed' }),
      Task.countDocuments({ status: { $in: ['pending', 'in-progress'] } }),
      DocumentModel.find()
        .sort({ createdAt: -1 })
        .limit(5)
        .select('originalName status chunkCount createdAt')
        .lean(),
      ExecutionLog.find()
        .sort({ createdAt: -1 })
        .limit(5)
        .select('agentName userRequest status durationMs createdAt')
        .lean(),
      Task.find()
        .sort({ createdAt: -1 })
        .limit(5)
        .select('title status priority createdAt')
        .lean(),
    ]);

    const recentActivities = [
      ...recentDocs.map((doc) => ({
        id: `doc-${doc._id}`,
        type: 'document',
        title: `Document "${doc.originalName}" (${doc.status})`,
        detail: `${doc.chunkCount || 0} chunks indexed`,
        status: doc.status,
        timestamp: doc.createdAt,
      })),
      ...recentLogs.map((log) => ({
        id: `agent-${log._id}`,
        type: 'agent',
        title: `${log.agentName} execution`,
        detail:
          log.userRequest.length > 80
            ? `${log.userRequest.slice(0, 80)}...`
            : log.userRequest,
        status: log.status,
        timestamp: log.createdAt,
      })),
      ...recentTasks.map((task) => ({
        id: `task-${task._id}`,
        type: 'task',
        title: `Task: ${task.title}`,
        detail: `Priority: ${task.priority}`,
        status: task.status,
        timestamp: task.createdAt,
      })),
    ]
      .sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp))
      .slice(0, 10);

    return res.status(200).json({
      success: true,
      stats: {
        totalDocuments,
        indexedDocuments,
        totalChunks,
        totalConversations,
        totalAgentExecutions,
        completedTasks,
        pendingTasks,
      },
      recentActivities,
      connectionStatus: {
        database: db,
        gemini,
      },
    });
  } catch (error) {
    return next(error);
  }
};

export const getSettingsOverview = (_req, res) => {
  res.status(200).json({
    success: true,
    settings: {
      application: {
        appName: domainConfig.appName,
        appTagline: domainConfig.appTagline,
        domainName: domainConfig.domainName,
        description: domainConfig.description,
      },
      ai: getGeminiStatus(),
      retrieval: {
        chunkSize: domainConfig.ragDefaults.chunkSize,
        chunkOverlap: domainConfig.ragDefaults.chunkOverlap,
        topK: domainConfig.ragDefaults.topK,
        vectorIndexName: domainConfig.ragDefaults.vectorIndexName,
        minSimilarityScore: domainConfig.ragDefaults.minSimilarityScore,
      },
      agent: {
        maxSteps: domainConfig.agentDefaults.maxSteps,
        registeredTools: listRegisteredTools().map((t) => ({
          name: t.name,
          description: t.description,
          requiresApproval: t.requiresApproval,
        })),
      },
      database: getDbStatus(),
      examplePrompts: domainConfig.examplePrompts,
    },
  });
};
