import { searchTool } from './searchTool.js';
import { calculatorTool } from './calculatorTool.js';
import { reportTool } from './reportTool.js';
import { taskTool } from './taskTool.js';

/**
 * Centralized Tool Registry.
 * Add domain-specific tools here during a hackathon and register them
 * in agentTemplates.js to expose them to Gemini function calling.
 */
const REGISTERED_TOOLS = new Map([
  [searchTool.name, searchTool],
  [calculatorTool.name, calculatorTool],
  [reportTool.name, reportTool],
  [taskTool.name, taskTool],
]);

export const getRegisteredTool = (name) => REGISTERED_TOOLS.get(name) || null;

export const listRegisteredTools = () =>
  Array.from(REGISTERED_TOOLS.values()).map((tool) => ({
    name: tool.name,
    description: tool.description,
    requiresApproval: Boolean(tool.requiresApproval),
    parameters: tool.parameters,
  }));

export const getGeminiFunctionDeclarations = (allowedToolNames = []) => {
  const declarations = [];
  for (const name of allowedToolNames) {
    const tool = REGISTERED_TOOLS.get(name);
    if (!tool) continue;
    declarations.push({
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    });
  }
  return declarations;
};

export const validateToolCall = (name, rawArgs, allowedToolNames = null) => {
  const tool = REGISTERED_TOOLS.get(name);
  if (!tool) {
    return {
      valid: false,
      tool: null,
      error: `Tool "${name}" is not registered.`,
    };
  }

  if (Array.isArray(allowedToolNames) && !allowedToolNames.includes(name)) {
    return {
      valid: false,
      tool: null,
      error: `Tool "${name}" is not enabled for this agent.`,
    };
  }

  const validation = tool.validate(rawArgs);
  if (!validation.valid) {
    return {
      valid: false,
      tool,
      error: validation.error,
    };
  }

  return {
    valid: true,
    tool,
    sanitizedArgs: validation.sanitizedArgs,
    error: null,
  };
};

export const executeRegisteredTool = async (name, sanitizedArgs, context = {}) => {
  const tool = REGISTERED_TOOLS.get(name);
  if (!tool) {
    return {
      success: false,
      data: null,
      error: `Tool "${name}" is not registered.`,
      durationMs: 0,
    };
  }

  const startedAt = Date.now();
  try {
    const result = await tool.execute(sanitizedArgs, context);
    return {
      success: Boolean(result?.success),
      data: result?.data ?? null,
      error: result?.error ?? null,
      durationMs: Date.now() - startedAt,
    };
  } catch (error) {
    return {
      success: false,
      data: null,
      error: error.message || 'Tool execution failed unexpectedly.',
      durationMs: Date.now() - startedAt,
    };
  }
};
