import mongoose from 'mongoose';

const taskSchema = new mongoose.Schema(
  {
    ownerId: {
      type: String,
      default: 'workspace-admin',
      index: true,
    },
    title: {
      type: String,
      required: [true, 'Task title is required'],
      trim: true,
      maxlength: [200, 'Task title cannot exceed 200 characters'],
    },
    description: {
      type: String,
      default: '',
      trim: true,
      maxlength: [2000, 'Task description cannot exceed 2000 characters'],
    },
    priority: {
      type: String,
      enum: ['low', 'medium', 'high'],
      default: 'medium',
    },
    status: {
      type: String,
      enum: ['pending', 'in-progress', 'completed'],
      default: 'pending',
    },
    sourceAgentId: {
      type: String,
      default: null,
    },
    executionLogId: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'ExecutionLog',
      default: null,
    },
  },
  {
    timestamps: true,
  }
);

taskSchema.index({ createdAt: -1 });
taskSchema.index({ status: 1 });

export const Task = mongoose.model('Task', taskSchema);
