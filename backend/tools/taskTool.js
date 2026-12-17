import mongoose from 'mongoose';
import { Type } from '@google/genai';
import { Task } from '../models/Task.js';

const VALID_PRIORITIES = ['low', 'medium', 'high'];
const VALID_STATUSES = ['pending', 'in-progress', 'completed'];

export const taskTool = {
  name: 'task_manager',
  description:
    'Create a new follow-up task or update an existing task status in MongoDB. Requires explicit user approval before execution.',
  requiresApproval: true,
  parameters: {
    type: Type.OBJECT,
    properties: {
      action: {
        type: Type.STRING,
        description: 'Operation to perform: "create" (default) or "update_status".',
      },
      title: {
        type: Type.STRING,
        description: 'Short, actionable task title (required when action is "create").',
      },
      description: {
        type: Type.STRING,
        description: 'Detailed task description or acceptance criteria.',
      },
      priority: {
        type: Type.STRING,
        description: 'Task priority: "low", "medium", or "high".',
      },
      taskId: {
        type: Type.STRING,
        description: 'MongoDB Task ID (required when action is "update_status").',
      },
      status: {
        type: Type.STRING,
        description: 'Target status for "update_status": "pending", "in-progress", or "completed".',
      },
    },
    required: ['title'],
  },
  validate(args) {
    if (!args || typeof args !== 'object') {
      return { valid: false, error: 'Arguments must be an object.' };
    }

    const action = typeof args.action === 'string' ? args.action.trim().toLowerCase() : 'create';
    if (action !== 'create' && action !== 'update_status') {
      return { valid: false, error: 'Argument "action" must be "create" or "update_status".' };
    }

    if (action === 'update_status') {
      const taskId = typeof args.taskId === 'string' ? args.taskId.trim() : '';
      const status = typeof args.status === 'string' ? args.status.trim().toLowerCase() : '';
      if (!mongoose.Types.ObjectId.isValid(taskId)) {
        return { valid: false, error: 'A valid "taskId" is required for update_status.' };
      }
      if (!VALID_STATUSES.includes(status)) {
        return {
          valid: false,
          error: `Argument "status" must be one of: ${VALID_STATUSES.join(', ')}.`,
        };
      }
      return {
        valid: true,
        sanitizedArgs: {
          action,
          taskId,
          status,
        },
      };
    }

    const title = typeof args.title === 'string' ? args.title.trim() : '';
    if (!title) {
      return { valid: false, error: 'Argument "title" is required to create a task.' };
    }
    if (title.length > 200) {
      return { valid: false, error: 'Argument "title" must not exceed 200 characters.' };
    }

    const description = typeof args.description === 'string' ? args.description.trim() : '';
    const rawPriority =
      typeof args.priority === 'string' ? args.priority.trim().toLowerCase() : 'medium';
    const priority = VALID_PRIORITIES.includes(rawPriority) ? rawPriority : 'medium';

    return {
      valid: true,
      sanitizedArgs: {
        action: 'create',
        title,
        description: description.slice(0, 2000),
        priority,
      },
    };
  },
  async execute(args, context = {}) {
    if (args.action === 'update_status') {
      const updated = await Task.findByIdAndUpdate(
        args.taskId,
        { status: args.status },
        { returnDocument: 'after', runValidators: true }
      );
      if (!updated) {
        return {
          success: false,
          data: null,
          error: `Task with id "${args.taskId}" was not found.`,
        };
      }
      return {
        success: true,
        data: {
          action: 'update_status',
          task: {
            id: String(updated._id),
            title: updated.title,
            description: updated.description,
            priority: updated.priority,
            status: updated.status,
            updatedAt: updated.updatedAt,
          },
        },
        error: null,
      };
    }

    const task = await Task.create({
      ownerId: context.ownerId || 'workspace-admin',
      title: args.title,
      description: args.description || '',
      priority: args.priority || 'medium',
      status: 'pending',
      sourceAgentId: context.agentId || null,
      executionLogId: context.executionLogId || null,
    });

    return {
      success: true,
      data: {
        action: 'create',
        task: {
          id: String(task._id),
          title: task.title,
          description: task.description,
          priority: task.priority,
          status: task.status,
          createdAt: task.createdAt,
        },
      },
      error: null,
    };
  },
};
