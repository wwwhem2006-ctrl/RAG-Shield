import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  CheckSquare,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { api } from '../services/api';

const PRIORITY_BADGE = {
  high: 'badge-danger',
  medium: 'badge-warning',
  low: 'badge-blue',
};

const STATUS_BADGE = {
  pending: 'badge-warning',
  'in-progress': 'badge-blue',
  completed: 'badge-success',
};

export function Tasks({ addToast }) {
  const [tasks, setTasks] = useState([]);
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [updatingId, setUpdatingId] = useState(null);
  const [error, setError] = useState(null);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listTasks(filter === 'all' ? undefined : filter);
      setTasks(res.tasks || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    loadTasks();
  }, [loadTasks]);

  const handleStatusChange = async (taskId, newStatus) => {
    setUpdatingId(taskId);
    try {
      const res = await api.updateTask(taskId, { status: newStatus });
      setTasks((prev) =>
        prev.map((t) => (t._id === taskId ? res.task : t))
      );
      addToast(`Task status updated to "${newStatus}".`, 'success');
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setUpdatingId(null);
    }
  };

  return (
    <div>
      {error && (
        <div className="alert alert-danger">
          <AlertCircle size={18} style={{ flexShrink: 0 }} />
          <span>{error}</span>
        </div>
      )}

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '12px',
          flexWrap: 'wrap',
          marginBottom: '16px',
        }}
      >
        <div className="mode-tabs" role="tablist" aria-label="Task status filter">
          {[
            { id: 'all', label: 'All' },
            { id: 'pending', label: 'Pending' },
            { id: 'in-progress', label: 'In Progress' },
            { id: 'completed', label: 'Completed' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              className={`mode-tab ${filter === tab.id ? 'active' : ''}`}
              onClick={() => setFilter(tab.id)}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          className="btn btn-secondary btn-sm"
          onClick={loadTasks}
          disabled={loading}
        >
          <RefreshCw size={14} className={loading ? 'spin' : ''} />
          Refresh
        </button>
      </div>

      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            <CheckSquare size={17} style={{ color: 'var(--accent-blue)' }} />
            Agent-Generated Tasks ({tasks.length})
          </h3>
        </div>

        {loading && tasks.length === 0 ? (
          <div className="empty-state">
            <Loader2 size={24} className="spin" />
            <span>Loading tasks...</span>
          </div>
        ) : tasks.length === 0 ? (
          <div className="empty-state">
            <CheckSquare size={28} />
            <span>
              No tasks found. Ask the Task Management Agent to research a topic
              and create a follow-up task, then approve it.
            </span>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Title & Description</th>
                  <th>Priority</th>
                  <th>Status</th>
                  <th>Created</th>
                  <th style={{ textAlign: 'right' }}>Update Status</th>
                </tr>
              </thead>
              <tbody>
                {tasks.map((task) => (
                  <tr key={task._id}>
                    <td style={{ maxWidth: '460px' }}>
                      <div style={{ fontWeight: 600 }}>{task.title}</div>
                      {task.description && (
                        <div
                          style={{
                            color: 'var(--text-secondary)',
                            fontSize: '12px',
                            marginTop: '4px',
                          }}
                        >
                          {task.description}
                        </div>
                      )}
                      {task.sourceAgentId && (
                        <div
                          style={{
                            color: 'var(--text-muted)',
                            fontSize: '11px',
                            marginTop: '4px',
                          }}
                        >
                          Created by: {task.sourceAgentId}
                        </div>
                      )}
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          PRIORITY_BADGE[task.priority] || 'badge-neutral'
                        }`}
                      >
                        {task.priority}
                      </span>
                    </td>
                    <td>
                      <span
                        className={`badge ${
                          STATUS_BADGE[task.status] || 'badge-neutral'
                        }`}
                      >
                        {task.status}
                      </span>
                    </td>
                    <td style={{ color: 'var(--text-secondary)', whiteSpace: 'nowrap' }}>
                      {new Date(task.createdAt).toLocaleString()}
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <select
                        className="select"
                        style={{ width: 'auto', padding: '5px 10px' }}
                        value={task.status}
                        disabled={updatingId === task._id}
                        onChange={(e) =>
                          handleStatusChange(task._id, e.target.value)
                        }
                        aria-label={`Change status for ${task.title}`}
                      >
                        <option value="pending">Pending</option>
                        <option value="in-progress">In Progress</option>
                        <option value="completed">Completed</option>
                      </select>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
