import { Fragment, useCallback, useEffect, useState } from 'react';
import {
  Activity,
  AlertCircle,
  ChevronDown,
  ChevronRight,
  Loader2,
  RefreshCw,
} from 'lucide-react';
import { api } from '../services/api';

const LOG_STATUS_BADGE = {
  completed: 'badge-success',
  running: 'badge-blue',
  awaiting_approval: 'badge-warning',
  failed: 'badge-danger',
  rejected: 'badge-danger',
};

export function ExecutionLogs({ addToast }) {
  const [logs, setLogs] = useState([]);
  const [expandedId, setExpandedId] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadLogs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listExecutionLogs(50);
      setLogs(res.logs || []);
    } catch (err) {
      setError(err.message);
      addToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    loadLogs();
  }, [loadLogs]);

  return (
    <div>
      {error && (
        <div className="alert alert-danger">
          <AlertCircle size={18} style={{ flexShrink: 0 }} />
          <span>{error}</span>
        </div>
      )}

      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            <Activity size={17} style={{ color: 'var(--accent-purple)' }} />
            Agent Execution Logs ({logs.length})
          </h3>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={loadLogs}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
            Refresh
          </button>
        </div>

        {loading && logs.length === 0 ? (
          <div className="empty-state">
            <Loader2 size={24} className="spin" />
            <span>Loading agent execution logs...</span>
          </div>
        ) : logs.length === 0 ? (
          <div className="empty-state">
            <Activity size={28} />
            <span>
              No execution logs yet. Run an AI agent in AI Assistant or AI
              Agents to inspect tool traces here.
            </span>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th style={{ width: '32px' }} />
                  <th>Agent</th>
                  <th>User Request</th>
                  <th>Selected Tools</th>
                  <th>Status</th>
                  <th>Duration</th>
                  <th>Timestamp</th>
                </tr>
              </thead>
              <tbody>
                {logs.map((log) => {
                  const isOpen = expandedId === log._id;
                  return (
                    <Fragment key={log._id}>
                      <tr
                        style={{ cursor: 'pointer' }}
                        onClick={() =>
                          setExpandedId(isOpen ? null : log._id)
                        }
                      >
                        <td>
                          {isOpen ? (
                            <ChevronDown size={15} />
                          ) : (
                            <ChevronRight size={15} />
                          )}
                        </td>
                        <td style={{ fontWeight: 600, whiteSpace: 'nowrap' }}>
                          {log.agentName}
                        </td>
                        <td style={{ maxWidth: '340px' }}>
                          <div
                            style={{
                              overflow: 'hidden',
                              textOverflow: 'ellipsis',
                              whiteSpace: 'nowrap',
                            }}
                            title={log.userRequest}
                          >
                            {log.userRequest}
                          </div>
                        </td>
                        <td>
                          <div
                            style={{
                              display: 'flex',
                              flexWrap: 'wrap',
                              gap: '4px',
                            }}
                          >
                            {log.selectedTools?.length > 0 ? (
                              log.selectedTools.map((tool) => (
                                <span
                                  key={tool}
                                  className="badge badge-neutral mono"
                                  style={{ fontSize: '11px' }}
                                >
                                  {tool}
                                </span>
                              ))
                            ) : (
                              <span style={{ color: 'var(--text-muted)' }}>
                                None
                              </span>
                            )}
                          </div>
                        </td>
                        <td>
                          <span
                            className={`badge ${
                              LOG_STATUS_BADGE[log.status] || 'badge-neutral'
                            }`}
                          >
                            {log.status}
                          </span>
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          {log.durationMs ?? 0} ms
                        </td>
                        <td
                          style={{
                            color: 'var(--text-secondary)',
                            whiteSpace: 'nowrap',
                          }}
                        >
                          {new Date(log.createdAt).toLocaleString()}
                        </td>
                      </tr>

                      {isOpen && (
                        <tr>
                          <td colSpan={7} style={{ backgroundColor: 'var(--bg-elevated)' }}>
                            <div style={{ padding: '8px 4px', display: 'flex', flexDirection: 'column', gap: '12px' }}>
                              {log.error && (
                                <div className="alert alert-danger" style={{ marginBottom: 0 }}>
                                  <AlertCircle size={16} />
                                  <span>{log.error}</span>
                                </div>
                              )}

                              <div>
                                <div style={{ fontWeight: 600, fontSize: '12px', marginBottom: '6px' }}>
                                  Tool Execution Steps ({log.steps?.length || 0})
                                </div>
                                {log.steps?.length > 0 ? (
                                  <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                                    {log.steps.map((step) => (
                                      <div
                                        key={step.stepNumber}
                                        style={{
                                          padding: '10px',
                                          borderRadius: '8px',
                                          backgroundColor: 'var(--bg-surface)',
                                          border: '1px solid var(--border-subtle)',
                                        }}
                                      >
                                        <div
                                          style={{
                                            display: 'flex',
                                            justifyContent: 'space-between',
                                            marginBottom: '6px',
                                          }}
                                        >
                                          <span className="mono" style={{ fontWeight: 600 }}>
                                            Step {step.stepNumber}: {step.toolName}
                                          </span>
                                          <span className="badge badge-neutral">
                                            {step.status} • {step.durationMs} ms
                                          </span>
                                        </div>
                                        <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                                          <strong>Arguments:</strong>
                                          <pre
                                            style={{
                                              margin: '4px 0 8px',
                                              padding: '8px',
                                              borderRadius: '6px',
                                              backgroundColor: 'var(--bg-canvas)',
                                              overflowX: 'auto',
                                            }}
                                          >
                                            {JSON.stringify(step.arguments, null, 2)}
                                          </pre>
                                          {step.result && (
                                            <>
                                              <strong>Result:</strong>
                                              <pre
                                                style={{
                                                  margin: '4px 0 0',
                                                  padding: '8px',
                                                  borderRadius: '6px',
                                                  backgroundColor: 'var(--bg-canvas)',
                                                  maxHeight: '180px',
                                                  overflow: 'auto',
                                                }}
                                              >
                                                {JSON.stringify(step.result, null, 2)}
                                              </pre>
                                            </>
                                          )}
                                          {step.error && (
                                            <div style={{ color: 'var(--status-danger)', marginTop: '4px' }}>
                                              Error: {step.error}
                                            </div>
                                          )}
                                        </div>
                                      </div>
                                    ))}
                                  </div>
                                ) : (
                                  <span style={{ color: 'var(--text-muted)', fontSize: '12px' }}>
                                    No tool calls were invoked during this run.
                                  </span>
                                )}
                              </div>

                              {log.finalResponse && (
                                <div>
                                  <div style={{ fontWeight: 600, fontSize: '12px', marginBottom: '4px' }}>
                                    Final Response
                                  </div>
                                  <div
                                    style={{
                                      padding: '10px',
                                      borderRadius: '8px',
                                      backgroundColor: 'var(--bg-surface)',
                                      border: '1px solid var(--border-subtle)',
                                      whiteSpace: 'pre-wrap',
                                      fontSize: '13px',
                                    }}
                                  >
                                    {log.finalResponse}
                                  </div>
                                </div>
                              )}
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
