import crypto from 'crypto';
import { executeRegisteredTool, validateToolCall } from '../tools/toolRegistry.js';

const canonicalizeValue = (value) => {
  if (Array.isArray(value)) {
    return value.map(canonicalizeValue);
  }
  if (value && typeof value === 'object') {
    const sorted = {};
    for (const key of Object.keys(value).sort()) {
      sorted[key] = canonicalizeValue(value[key]);
    }
    return sorted;
  }
  return value;
};

export const computeApprovalHash = (toolName, validatedArgs) => {
  const payload = JSON.stringify({
    toolName,
    validatedArgs: canonicalizeValue(validatedArgs),
  });
  return crypto.createHash('sha256').update(payload).digest('hex');
};

export const createPendingApprovalRecord = ({
  toolName,
  validatedArgs,
  stepNumber,
  conversationContents,
  completedFunctionResponses = [],
  remainingCalls = [],
  collectedSources = [],
  remainingSteps = 0,
  conversationId = null,
}) => {
  return {
    approvalId: crypto.randomUUID(),
    toolName,
    validatedArgs,
    argsHash: computeApprovalHash(toolName, validatedArgs),
    status: 'pending',
    stepNumber,
    requestedAt: new Date(),
    resolvedAt: null,
    conversationContents,
    completedFunctionResponses,
    remainingCalls,
    collectedSources,
    remainingSteps,
    conversationId,
  };
};

export const processValidatedToolCall = async ({
  toolName,
  rawArgs,
  allowedToolNames,
  stepNumber,
  context,
}) => {
  const validation = validateToolCall(toolName, rawArgs, allowedToolNames);

  if (!validation.valid) {
    return {
      status: 'failed',
      requiresApproval: false,
      sanitizedArgs: rawArgs || {},
      executionResult: {
        success: false,
        data: null,
        error: validation.error,
        durationMs: 0,
      },
      stepRecord: {
        stepNumber,
        toolName,
        arguments: rawArgs || {},
        status: 'failed',
        result: null,
        error: validation.error,
        durationMs: 0,
        timestamp: new Date(),
      },
    };
  }

  if (validation.tool.requiresApproval) {
    return {
      status: 'awaiting_approval',
      requiresApproval: true,
      sanitizedArgs: validation.sanitizedArgs,
      executionResult: null,
      stepRecord: {
        stepNumber,
        toolName,
        arguments: validation.sanitizedArgs,
        status: 'awaiting_approval',
        result: null,
        error: null,
        durationMs: 0,
        timestamp: new Date(),
      },
    };
  }

  const executionResult = await executeRegisteredTool(
    toolName,
    validation.sanitizedArgs,
    context
  );

  return {
    status: executionResult.success ? 'executed' : 'failed',
    requiresApproval: false,
    sanitizedArgs: validation.sanitizedArgs,
    executionResult,
    stepRecord: {
      stepNumber,
      toolName,
      arguments: validation.sanitizedArgs,
      status: executionResult.success ? 'executed' : 'failed',
      result: executionResult.data,
      error: executionResult.error,
      durationMs: executionResult.durationMs,
      timestamp: new Date(),
    },
  };
};
