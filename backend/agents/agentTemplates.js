import { Agent } from '../models/Agent.js';
import { domainConfig } from '../config/domain.js';
import { logger } from '../utils/logger.js';

/**
 * Default Agent Templates.
 * Customize these agents or add new templates for your hackathon problem statement.
 */
export const AGENT_TEMPLATES = [
  {
    agentId: 'research-agent',
    name: 'Research Agent',
    role: 'Knowledge Retrieval & Synthesis Specialist',
    description:
      'Searches uploaded knowledge base documents, performs supporting calculations, and produces well-cited structured reports.',
    instructions:
      'Search the knowledge base thoroughly before answering. Combine retrieved facts with precise calculations when needed, and use the report generator for multi-section deliverables. Always cite document names, chunk numbers, and page numbers.',
    enabledTools: ['knowledge_search', 'calculator', 'generate_report'],
    maxSteps: domainConfig.agentDefaults.maxSteps,
    isActive: true,
  },
  {
    agentId: 'document-analysis-agent',
    name: 'Document Analysis Agent',
    role: 'Policy & Quantitative Document Analyst',
    description:
      'Analyzes uploaded policies, specifications, or operational documents to extract rules, numeric limits, and structured comparisons.',
    instructions:
      'Use knowledge_search to inspect relevant sections across documents, validate numeric rules or thresholds with calculator, and present findings clearly using generate_report when appropriate. Flag any missing information explicitly.',
    enabledTools: ['knowledge_search', 'calculator', 'generate_report'],
    maxSteps: domainConfig.agentDefaults.maxSteps,
    isActive: true,
  },
  {
    agentId: 'task-management-agent',
    name: 'Task Management Agent',
    role: 'Action Planning & Workflow Coordinator',
    description:
      'Researches organizational knowledge, summarizes key policies or findings, and proposes actionable MongoDB tasks gated by user approval.',
    instructions:
      'First retrieve relevant context using knowledge_search and perform any needed calculations. Then summarize your findings and call task_manager to propose follow-up tasks. Remember that task creation and status updates always pause for user approval.',
    enabledTools: ['knowledge_search', 'calculator', 'generate_report', 'task_manager'],
    maxSteps: domainConfig.agentDefaults.maxSteps,
    isActive: true,
  },
];

export const getAgentTemplateById = (agentId) =>
  AGENT_TEMPLATES.find((agent) => agent.agentId === agentId) || null;

export const syncAgentTemplatesToDb = async () => {
  try {
    for (const template of AGENT_TEMPLATES) {
      await Agent.findOneAndUpdate(
        { agentId: template.agentId },
        {
          $setOnInsert: {
            agentId: template.agentId,
            name: template.name,
            role: template.role,
            description: template.description,
            instructions: template.instructions,
            enabledTools: template.enabledTools,
            maxSteps: template.maxSteps,
            isActive: template.isActive,
          },
        },
        { upsert: true, returnDocument: 'after' }
      );
    }
  } catch (error) {
    logger.warn('Could not sync agent templates to MongoDB', { error: error.message });
  }
};
