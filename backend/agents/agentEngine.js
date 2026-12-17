import { getGeminiClient, getGeminiConfig } from '../config/gemini.js';
import { domainConfig } from '../config/domain.js';
import { Agent } from '../models/Agent.js';
import { ExecutionLog } from '../models/ExecutionLog.js';
import { buildAgentSystemPrompt } from '../prompts/agentPrompt.js';
import {
  executeRegisteredTool,
  getGeminiFunctionDeclarations,
  listRegisteredTools,
  validateToolCall,
} from '../tools/toolRegistry.js';
import { getAgentTemplateById } from './agentTemplates.js';
import {
  computeApprovalHash,
  createPendingApprovalRecord,
  processValidatedToolCall,
} from './agentExecutor.js';
import { AppError } from '../middleware/errorMiddleware.js';

const loadAgentDefinition = async (agentId) => {
  const dbAgent = await Agent.findOne({ agentId, isActive: true }).lean();
  if (dbAgent) return dbAgent;

  const fallback = getAgentTemplateById(agentId);
  if (!fallback) {
    throw new AppError(`Agent "${agentId}" was not found.`, 404);
  }
  return fallback;
};

const extractSourcesFromToolResult = (toolName, executionResult, targetArray) => {
  if (toolName !== 'knowledge_search' || !executionResult?.success) return;
  const results = executionResult?.data?.results;
  if (!Array.isArray(results)) return;

  for (const item of results) {
    const key = `${item.documentId}:${item.chunkIndex}`;
    const exists = targetArray.some(
      (s) => `${s.documentId}:${s.chunkIndex}` === key
    );
    if (!exists) {
      targetArray.push({
        documentId: item.documentId,
        documentName: item.documentName,
        chunkIndex: item.chunkIndex,
        pageNumber: item.pageNumber ?? null,
        verificationStatus: item.verificationStatus || 'unverified',
        score: item.score ?? null,
        originalPassage: item.originalPassage || item.content || '',
        excerpt: item.excerpt || item.content?.slice(0, 260) || '',
      });
    }
  }
};

const sanitizePendingApprovalForClient = (executionLogId, pendingApproval) => {
  if (!pendingApproval) return null;
  return {
    executionLogId: String(executionLogId),
    approvalId: pendingApproval.approvalId,
    toolName: pendingApproval.toolName,
    arguments: pendingApproval.validatedArgs,
    status: pendingApproval.status,
    requestedAt: pendingApproval.requestedAt,
  };
};

const runAgentLoop = async ({
  ai,
  model,
  systemInstruction,
  functionDeclarations,
  agent,
  executionLog,
  contents,
  collectedSources,
  maxIterations,
  startedAt,
  conversationId = null,
  ownerId = 'workspace-admin',
  documentIds = [],
}) => {
  let stepCounter = executionLog.steps.length;

  for (let iteration = 0; iteration < maxIterations; iteration += 1) {
    const response = await ai.models.generateContent({
      model,
      contents,
      config: {
        systemInstruction,
        tools:
          functionDeclarations.length > 0
            ? [{ functionDeclarations }]
            : undefined,
        temperature: 0.2,
      },
    });

    const functionCalls = response?.functionCalls || [];
    if (functionCalls.length === 0) {
      const finalText =
        response?.text?.trim() ||
        'Agent execution completed without additional text output.';

      executionLog.status = 'completed';
      executionLog.finalResponse = finalText;
      executionLog.durationMs = Date.now() - startedAt;
      await executionLog.save();

      return {
        status: 'completed',
        executionLogId: String(executionLog._id),
        agentId: agent.agentId,
        agentName: agent.name,
        answer: finalText,
        sources: collectedSources,
        steps: executionLog.steps,
        pendingApproval: null,
        durationMs: executionLog.durationMs,
      };
    }

    const modelContent = response?.candidates?.[0]?.content;
    if (modelContent) {
      contents.push(modelContent);
    }

    const functionResponseParts = [];

    for (let idx = 0; idx < functionCalls.length; idx += 1) {
      const call = functionCalls[idx];
      stepCounter += 1;

      if (!executionLog.selectedTools.includes(call.name)) {
        executionLog.selectedTools.push(call.name);
      }

      const outcome = await processValidatedToolCall({
        toolName: call.name,
        rawArgs: call.args || {},
        allowedToolNames: agent.enabledTools,
        stepNumber: stepCounter,
        context: {
          agentId: agent.agentId,
          executionLogId: executionLog._id,
          ownerId,
          documentIds,
        },
      });

      executionLog.steps.push(outcome.stepRecord);

      if (outcome.requiresApproval) {
        const remainingCalls = functionCalls.slice(idx + 1).map((c) => ({
          name: c.name,
          args: c.args || {},
        }));

        const pendingApproval = createPendingApprovalRecord({
          toolName: call.name,
          validatedArgs: outcome.sanitizedArgs,
          stepNumber: stepCounter,
          conversationContents: contents,
          completedFunctionResponses: functionResponseParts,
          remainingCalls,
          collectedSources,
          remainingSteps: Math.max(0, maxIterations - iteration - 1),
          conversationId,
        });

        executionLog.status = 'awaiting_approval';
        executionLog.pendingApproval = pendingApproval;
        executionLog.durationMs = Date.now() - startedAt;
        await executionLog.save();

        const approvalPromptText =
          `Approval required before executing **${call.name}**.\n\n` +
          `Proposed arguments:\n\`\`\`json\n${JSON.stringify(outcome.sanitizedArgs, null, 2)}\n\`\`\`\n` +
          `Please approve or reject this action to continue.`;

        return {
          status: 'awaiting_approval',
          executionLogId: String(executionLog._id),
          agentId: agent.agentId,
          agentName: agent.name,
          answer: approvalPromptText,
          sources: collectedSources,
          steps: executionLog.steps,
          pendingApproval: sanitizePendingApprovalForClient(
            executionLog._id,
            pendingApproval
          ),
          durationMs: executionLog.durationMs,
        };
      }

      extractSourcesFromToolResult(
        call.name,
        outcome.executionResult,
        collectedSources
      );

      functionResponseParts.push({
        functionResponse: {
          name: call.name,
          response: outcome.executionResult.success
            ? { result: outcome.executionResult.data }
            : { error: outcome.executionResult.error },
        },
      });
    }

    contents.push({
      role: 'user',
      parts: functionResponseParts,
    });
  }

  // Max steps reached: request final synthesis without tools
  const summaryResponse = await ai.models.generateContent({
    model,
    contents: [
      ...contents,
      {
        role: 'user',
        parts: [
          {
            text: `Maximum tool iteration limit (${maxIterations}) reached. Provide a concise final answer summarizing your findings and any remaining actions.`,
          },
        ],
      },
    ],
    config: {
      systemInstruction,
      temperature: 0.2,
    },
  });

  const finalText =
    summaryResponse?.text?.trim() ||
    `Reached maximum tool execution limit (${maxIterations} steps).`;

  executionLog.status = 'completed';
  executionLog.finalResponse = finalText;
  executionLog.durationMs = Date.now() - startedAt;
  await executionLog.save();

  return {
    status: 'completed',
    executionLogId: String(executionLog._id),
    agentId: agent.agentId,
    agentName: agent.name,
    answer: finalText,
    sources: collectedSources,
    steps: executionLog.steps,
    pendingApproval: null,
    durationMs: executionLog.durationMs,
  };
};

export const executeAgent = async ({
  agentId = 'research-agent',
  userRequest,
  history = [],
  conversationId = null,
  ownerId = 'workspace-admin',
  documentIds = [],
}) => {
  const cleanRequest = String(userRequest || '').trim();
  if (!cleanRequest) {
    throw new AppError('A user request is required to execute an agent.', 400);
  }

  const agent = await loadAgentDefinition(agentId);
  const ai = getGeminiClient();
  const { model } = getGeminiConfig();

  const allTools = listRegisteredTools().filter((t) =>
    agent.enabledTools.includes(t.name)
  );
  const functionDeclarations = getGeminiFunctionDeclarations(agent.enabledTools);
  const systemInstruction = buildAgentSystemPrompt(agent, allTools);
  const maxIterations = Math.min(
    agent.maxSteps || domainConfig.agentDefaults.maxSteps,
    domainConfig.agentDefaults.maxSteps
  );

  const startedAt = Date.now();
  const executionLog = await ExecutionLog.create({
    ownerId,
    agentId: agent.agentId,
    agentName: agent.name,
    userRequest: cleanRequest,
    selectedTools: [],
    status: 'running',
    steps: [],
  });

  const contents = [
    ...history.slice(-6).map((msg) => ({
      role: msg.role === 'assistant' ? 'model' : 'user',
      parts: [{ text: msg.content }],
    })),
    {
      role: 'user',
      parts: [{ text: cleanRequest }],
    },
  ];

  try {
    return await runAgentLoop({
      ai,
      model,
      systemInstruction,
      functionDeclarations,
      agent,
      executionLog,
      contents,
      collectedSources: [],
      maxIterations,
      startedAt,
      conversationId,
      ownerId,
      documentIds,
    });
  } catch (error) {
    executionLog.status = 'failed';
    executionLog.error = error.message;
    executionLog.durationMs = Date.now() - startedAt;
    await executionLog.save();
    throw error;
  }
};

export const resolveAgentApproval = async ({
  executionLogId,
  approvalId,
  approved,
}) => {
  if (!executionLogId || !approvalId || typeof approved !== 'boolean') {
    throw new AppError(
      'executionLogId, approvalId, and boolean approved flag are required.',
      400
    );
  }

  // Atomically claim the pending approval to prevent duplicate execution
  const executionLog = await ExecutionLog.findOneAndUpdate(
    {
      _id: executionLogId,
      status: 'awaiting_approval',
      'pendingApproval.approvalId': approvalId,
      'pendingApproval.status': 'pending',
    },
    {
      $set: {
        'pendingApproval.status': 'processing',
      },
    },
    { returnDocument: 'after' }
  );

  if (!executionLog) {
    const existing = await ExecutionLog.findById(executionLogId);
    if (!existing) {
      throw new AppError('Agent execution log not found.', 404);
    }
    if (!existing.pendingApproval || existing.pendingApproval.approvalId !== approvalId) {
      throw new AppError('Matching approval request was not found on this execution.', 404);
    }
    throw new AppError(
      `Approval request has already been processed (status: ${existing.pendingApproval.status}). Duplicate execution is prevented.`,
      409
    );
  }

  const startedAt = Date.now();
  const pending = executionLog.pendingApproval;
  const expectedHash = computeApprovalHash(pending.toolName, pending.validatedArgs);

  if (expectedHash !== pending.argsHash) {
    executionLog.status = 'failed';
    executionLog.error = 'Approval payload integrity check failed.';
    executionLog.pendingApproval = {
      ...pending,
      status: 'rejected',
      resolvedAt: new Date(),
    };
    await executionLog.save();
    throw new AppError('Approval integrity check failed: tool arguments were altered.', 400);
  }

  const agent = await loadAgentDefinition(executionLog.agentId);
  const validation = validateToolCall(
    pending.toolName,
    pending.validatedArgs,
    agent.enabledTools
  );

  if (!validation.valid) {
    executionLog.status = 'failed';
    executionLog.error = validation.error;
    executionLog.pendingApproval = {
      ...pending,
      status: 'rejected',
      resolvedAt: new Date(),
    };
    await executionLog.save();
    throw new AppError(validation.error, 400);
  }

  const stepIdx = executionLog.steps.findIndex(
    (s) => s.stepNumber === pending.stepNumber && s.status === 'awaiting_approval'
  );

  if (!approved) {
    if (stepIdx !== -1) {
      executionLog.steps[stepIdx].status = 'rejected';
      executionLog.steps[stepIdx].error = 'User declined approval.';
      executionLog.steps[stepIdx].timestamp = new Date();
    }
    const cancelMessage = `Action cancelled: user declined approval to execute "${pending.toolName}".`;
    executionLog.status = 'rejected';
    executionLog.finalResponse = cancelMessage;
    executionLog.pendingApproval = {
      ...pending,
      status: 'rejected',
      resolvedAt: new Date(),
    };
    executionLog.durationMs += Date.now() - startedAt;
    await executionLog.save();

    return {
      status: 'rejected',
      executionLogId: String(executionLog._id),
      agentId: executionLog.agentId,
      agentName: executionLog.agentName,
      answer: cancelMessage,
      sources: pending.collectedSources || [],
      steps: executionLog.steps,
      pendingApproval: sanitizePendingApprovalForClient(
        executionLog._id,
        executionLog.pendingApproval
      ),
      durationMs: executionLog.durationMs,
    };
  }

  try {
    const executionResult = await executeRegisteredTool(
      pending.toolName,
      validation.sanitizedArgs,
      {
        agentId: executionLog.agentId,
        executionLogId: executionLog._id,
      }
    );

    if (stepIdx !== -1) {
      executionLog.steps[stepIdx].status = executionResult.success ? 'approved' : 'failed';
      executionLog.steps[stepIdx].result = executionResult.data;
      executionLog.steps[stepIdx].error = executionResult.error;
      executionLog.steps[stepIdx].durationMs = executionResult.durationMs;
      executionLog.steps[stepIdx].timestamp = new Date();
    }

    const functionResponseParts = [
      ...(pending.completedFunctionResponses || []),
      {
        functionResponse: {
          name: pending.toolName,
          response: executionResult.success
            ? { result: executionResult.data }
            : { error: executionResult.error },
        },
      },
    ];

    const collectedSources = [...(pending.collectedSources || [])];
    const remainingCalls = pending.remainingCalls || [];
    let stepCounter = executionLog.steps.length;

    for (const extraCall of remainingCalls) {
      stepCounter += 1;
      const outcome = await processValidatedToolCall({
        toolName: extraCall.name,
        rawArgs: extraCall.args,
        allowedToolNames: agent.enabledTools,
        stepNumber: stepCounter,
        context: {
          agentId: executionLog.agentId,
          executionLogId: executionLog._id,
        },
      });
      executionLog.steps.push(outcome.stepRecord);
      extractSourcesFromToolResult(
        extraCall.name,
        outcome.executionResult,
        collectedSources
      );
      functionResponseParts.push({
        functionResponse: {
          name: extraCall.name,
          response: outcome.executionResult?.success
            ? { result: outcome.executionResult.data }
            : { error: outcome.executionResult?.error || 'Skipped' },
        },
      });
    }

    const contents = [
      ...(pending.conversationContents || []),
      {
        role: 'user',
        parts: functionResponseParts,
      },
    ];

    executionLog.pendingApproval = {
      ...pending,
      status: 'executed',
      resolvedAt: new Date(),
    };
    executionLog.status = 'running';
    await executionLog.save();

    const ai = getGeminiClient();
    const { model } = getGeminiConfig();
    const allTools = listRegisteredTools().filter((t) =>
      agent.enabledTools.includes(t.name)
    );
    const functionDeclarations = getGeminiFunctionDeclarations(agent.enabledTools);
    const systemInstruction = buildAgentSystemPrompt(agent, allTools);

    return await runAgentLoop({
      ai,
      model,
      systemInstruction,
      functionDeclarations,
      agent,
      executionLog,
      contents,
      collectedSources,
      maxIterations: Math.max(1, pending.remainingSteps || 2),
      startedAt,
      conversationId: pending.conversationId || null,
    });
  } catch (error) {
    executionLog.status = 'failed';
    executionLog.error = error.message;
    executionLog.durationMs += Date.now() - startedAt;
    await executionLog.save();
    throw error;
  }
};
