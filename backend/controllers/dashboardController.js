import { DocumentModel } from '../models/Document.js';
import { DocumentChunk } from '../models/DocumentChunk.js';
import { Conversation } from '../models/Conversation.js';
import { TrustedReference } from '../models/TrustedReference.js';
import { EvaluationRun } from '../models/EvaluationRun.js';
import { getDbStatus, isDbConnected } from '../config/db.js';
import { getGeminiStatus } from '../config/gemini.js';
import { domainConfig } from '../config/domain.js';

// Internal operations-only health endpoint (not surfaced in UI)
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
    gemini: {
      configured: gemini.configured,
      model: gemini.model,
      embeddingModel: gemini.embeddingModel,
      embeddingDimension: gemini.embeddingDimension,
    },
  });
};

export const getDashboardStats = async (req, res, next) => {
  try {
    const ownerId = req.user?.id || 'workspace-admin';

    if (!isDbConnected()) {
      return res.status(200).json({
        success: true,
        stats: {
          totalDocuments: 0,
          verifiedDocuments: 0,
          unverifiedDocuments: 0,
          suspiciousDocuments: 0,
          pendingDocuments: 0,
          totalChunks: 0,
          totalConversations: 0,
          trustedReferencesCount: 0,
        },
        recentDocuments: [],
        recentConversations: [],
        latestEvaluation: null,
      });
    }

    const baseDocFilter = { ownerId, isEvaluation: { $ne: true } };

    const [
      totalDocuments,
      verifiedDocuments,
      unverifiedDocuments,
      suspiciousDocuments,
      pendingDocuments,
      totalChunks,
      totalConversations,
      trustedReferencesCount,
      recentDocuments,
      recentConversations,
      latestEvaluation,
    ] = await Promise.all([
      DocumentModel.countDocuments(baseDocFilter),
      DocumentModel.countDocuments({ ...baseDocFilter, classification: 'verified' }),
      DocumentModel.countDocuments({ ...baseDocFilter, classification: 'unverified' }),
      DocumentModel.countDocuments({ ...baseDocFilter, classification: 'suspicious' }),
      DocumentModel.countDocuments({ ...baseDocFilter, classification: 'pending' }),
      DocumentChunk.countDocuments({ ownerId, isEvaluation: { $ne: true } }),
      Conversation.countDocuments({ ownerId, isEvaluation: { $ne: true } }),
      TrustedReference.countDocuments({ isEvaluation: { $ne: true } }),
      DocumentModel.find(baseDocFilter)
        .sort({ createdAt: -1 })
        .limit(6)
        .select('originalName fileSize pageCount classification verificationSummary createdAt')
        .lean(),
      Conversation.find({ ownerId, isEvaluation: { $ne: true } })
        .sort({ updatedAt: -1 })
        .limit(5)
        .select('title mode language selectedDocumentIds messages updatedAt')
        .lean(),
      EvaluationRun.findOne({ ownerId })
        .sort({ createdAt: -1 })
        .select('runName mode baselineMetrics ragShieldMetrics verificationMetrics createdAt')
        .lean(),
    ]);

    return res.status(200).json({
      success: true,
      stats: {
        totalDocuments,
        verifiedDocuments,
        unverifiedDocuments,
        suspiciousDocuments,
        pendingDocuments,
        totalChunks,
        totalConversations,
        trustedReferencesCount,
      },
      recentDocuments,
      recentConversations: recentConversations.map((c) => ({
        _id: c._id,
        title: c.title,
        mode: c.mode,
        language: c.language,
        messageCount: c.messages?.length || 0,
        selectedDocsCount: c.selectedDocumentIds?.length || 0,
        updatedAt: c.updatedAt,
      })),
      latestEvaluation: latestEvaluation || null,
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
        problemStatementId: domainConfig.problemStatementId,
        problemStatement: domainConfig.problemStatement,
        domainName: domainConfig.domainName,
        description: domainConfig.description,
      },
      supportedLanguages: domainConfig.supportedLanguages,
      examplePrompts: domainConfig.examplePrompts,
    },
  });
};
