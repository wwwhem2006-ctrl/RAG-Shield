import mongoose from 'mongoose';
import { Task } from '../models/Task.js';
import { AppError } from '../middleware/errorMiddleware.js';

const VALID_STATUSES = new Set(['pending', 'in-progress', 'completed']);
const VALID_PRIORITIES = new Set(['low', 'medium', 'high']);

export const listTasks = async (req, res, next) => {
  try {
    const ownerId = req.user?.id || 'workspace-admin';
    const filter = { ownerId };
    if (req.query.status && VALID_STATUSES.has(req.query.status)) {
      filter.status = req.query.status;
    }

    const tasks = await Task.find(filter).sort({ createdAt: -1 }).lean();

    return res.status(200).json({
      success: true,
      tasks,
    });
  } catch (error) {
    return next(error);
  }
};

export const updateTask = async (req, res, next) => {
  try {
    const { id } = req.params;
    if (!mongoose.Types.ObjectId.isValid(id)) {
      throw new AppError('Invalid task ID.', 400);
    }

    const updates = {};
    const { status, priority, title, description } = req.body || {};

    if (status !== undefined) {
      if (!VALID_STATUSES.has(status)) {
        throw new AppError(
          'Invalid status. Allowed values: pending, in-progress, completed.',
          400
        );
      }
      updates.status = status;
    }

    if (priority !== undefined) {
      if (!VALID_PRIORITIES.has(priority)) {
        throw new AppError(
          'Invalid priority. Allowed values: low, medium, high.',
          400
        );
      }
      updates.priority = priority;
    }

    if (title !== undefined) {
      const cleanTitle = typeof title === 'string' ? title.trim() : '';
      if (!cleanTitle) {
        throw new AppError('Task title cannot be empty.', 400);
      }
      updates.title = cleanTitle;
    }

    if (description !== undefined) {
      updates.description = typeof description === 'string' ? description.trim() : '';
    }

    if (Object.keys(updates).length === 0) {
      throw new AppError('No valid fields provided to update.', 400);
    }

    const ownerId = req.user?.id || 'workspace-admin';
    const task = await Task.findOneAndUpdate({ _id: id, ownerId }, updates, {
      returnDocument: 'after',
      runValidators: true,
    });

    if (!task) {
      throw new AppError('Task not found.', 404);
    }

    return res.status(200).json({
      success: true,
      task,
    });
  } catch (error) {
    return next(error);
  }
};
