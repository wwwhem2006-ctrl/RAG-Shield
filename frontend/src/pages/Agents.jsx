import { useCallback, useEffect, useState } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import {
  AlertCircle,
  Bot,
  CheckCircle2,
  Loader2,
  Play,
  ShieldAlert,
  Wrench,
  XCircle,
} from 'lucide-react';
import { api } from '../services/api';
import { SourceCard } from '../components/SourceCard';

const SAMPLE_AGENT_REQUEST =
  'Find the leave policy, summarize it and create a follow-up task.';

export function Agents({ addToast }) {
  const [agents, setAgents] = useState([]);
  const [tools, setTools] = useState([]);
  const [selectedAgentId, setSelectedAgentId] = useState('task-management-agent');
  const [userRequest, setUserRequest] = useState('');
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [approving, setApproving] = useState(false);
  const [execution, setExecution] = useState(null);
  const [error, setError] = useState(null);

  const loadAgents = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listAgents();
      setAgents(res.agents || []);
      setTools(res.tools || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadAgents();
  }, [loadAgents]);

  const handleExecute = async (e) => {
    e.preventDefault();
    if (!userRequest.trim() || running) return;

    setRunning(true);
    setError(null);
    setExecution(null);

    try {
      const res = await api.executeAgent({
        agentId: selectedAgentId,
        userRequest: userRequest.trim(),
      });
      setExecution(res.execution);
      addToast(
        res.execution.status === 'awaiting_approval'
          ? 'Agent paused and is awaiting your approval.'
          : 'Agent execution completed.',
        res.execution.status === 'awaiting_approval' ? 'info' : 'success'
      );
    } catch (err) {
      setError(err.message);
      addToast(err.message, 'error');
    } finally {
      setRunning(false);
    }
  };

  const handleApproval = async (approved) => {
    if (!execution?.pendingApproval || approving) return;
    setApproving(true);
    setError(null);

    try {
      const res = await api.approveAgentAction({
        executionLogId: execution.executionLogId,
        approvalId: execution.pendingApproval.approvalId,
        approved,
      });
      setExecution(res.execution);
      addToast(
        approved
          ? 'Approved action executed and agent completed.'
          : 'Action rejected by user.',
        approved ? 'success' : 'info'
      );
    } catch (err) {
      setError(err.message);
      addToast(err.message, 'error');
    } finally {
      setApproving(false);
    }
  };

  if (loading && agents.length === 0) {
    return (
      <div className="empty-state">
        <Loader2 size={24} className="spin" />
        <span>Loading AI agents and registered tools...</span>
      </div>
    );
  }

  return (
    <div>
      {error && (
        <div className="alert alert-danger">
          <AlertCircle size={18} style={{ flexShrink: 0 }} />
          <span>{error}</span>
        </div>
      )}

      {/* Agent Cards */}
      <div className="grid-3" style={{ marginBottom: '20px' }}>
        {agents.map((agent) => {
          const isSelected = agent.agentId === selectedAgentId;
          return (
            <div
              key={agent.agentId}
              className="card"
              onClick={() => setSelectedAgentId(agent.agentId)}
              style={{
                cursor: 'pointer',
                borderColor: isSelected
                  ? 'var(--accent-blue)'
                  : 'var(--border-subtle)',
                backgroundColor: isSelected
                  ? 'var(--accent-blue-soft)'
                  : 'var(--bg-surface)',
              }}
            >
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  marginBottom: '8px',
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <Bot size={18} style={{ color: 'var(--accent-purple)' }} />
                  <strong style={{ fontSize: '15px' }}>{agent.name}</strong>
                </div>
                {isSelected && <span className="badge badge-blue">Selected</span>}
              </div>

              <div
                style={{
                  fontSize: '12px',
                  color: 'var(--accent-blue)',
                  marginBottom: '8px',
                  fontWeight: 500,
                }}
              >
                {agent.role}
              </div>

              <p
                style={{
                  margin: '0 0 12px',
                  color: 'var(--text-secondary)',
                  fontSize: '13px',
                }}
              >
                {agent.description}
              </p>

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px' }}>
                {agent.enabledTools?.map((toolName) => (
                  <span key={toolName} className="badge badge-neutral">
                    <Wrench size={11} />
                    {toolName}
                  </span>
                ))}
              </div>
            </div>
          );
        })}
      </div>

      {/* Execution Runner */}
      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <Play size={17} style={{ color: 'var(--accent-blue)' }} />
              Execute Agent
            </h3>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => {
                setSelectedAgentId('task-management-agent');
                setUserRequest(SAMPLE_AGENT_REQUEST);
              }}
            >
              Load Sample Request
            </button>
          </div>

          <form onSubmit={handleExecute}>
            <div style={{ marginBottom: '12px' }}>
              <label
                htmlFor="agent-select"
                style={{
                  display: 'block',
                  marginBottom: '6px',
                  fontSize: '12px',
                  color: 'var(--text-secondary)',
                }}
              >
                Active Agent
              </label>
              <select
                id="agent-select"
                className="select"
                value={selectedAgentId}
                onChange={(e) => setSelectedAgentId(e.target.value)}
              >
                {agents.map((agent) => (
                  <option key={agent.agentId} value={agent.agentId}>
                    {agent.name} — {agent.role}
                  </option>
                ))}
              </select>
            </div>

            <div style={{ marginBottom: '14px' }}>
              <label
                htmlFor="agent-request"
                style={{
                  display: 'block',
                  marginBottom: '6px',
                  fontSize: '12px',
                  color: 'var(--text-secondary)',
                }}
              >
                Task / Objective
              </label>
              <textarea
                id="agent-request"
                className="textarea"
                rows={4}
                placeholder="Describe what the agent should research, calculate, summarize, or create..."
                value={userRequest}
                onChange={(e) => setUserRequest(e.target.value)}
                disabled={running}
              />
            </div>

            <button
              type="submit"
              className="btn btn-purple"
              disabled={!userRequest.trim() || running}
            >
              {running ? (
                <>
                  <Loader2 size={16} className="spin" />
                  Running Gemini Agent...
                </>
              ) : (
                <>
                  <Play size={16} />
                  Run Agent
                </>
              )}
            </button>
          </form>

          {tools.length > 0 && (
            <div style={{ marginTop: '20px' }}>
              <div
                style={{
                  fontSize: '12px',
                  fontWeight: 600,
                  color: 'var(--text-secondary)',
                  marginBottom: '8px',
                }}
              >
                Registered Tools ({tools.length})
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {tools.map((tool) => (
                  <div
                    key={tool.name}
                    style={{
                      padding: '8px 10px',
                      borderRadius: '8px',
                      backgroundColor: 'var(--bg-elevated)',
                      border: '1px solid var(--border-subtle)',
                      fontSize: '12px',
                    }}
                  >
                    <div
                      style={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        fontWeight: 600,
                      }}
                    >
                      <span className="mono">{tool.name}</span>
                      {tool.requiresApproval && (
                        <span className="badge badge-warning">
                          Approval Required
                        </span>
                      )}
                    </div>
                    <div style={{ color: 'var(--text-secondary)', marginTop: '2px' }}>
                      {tool.description}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Execution Output */}
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">Execution Output</h3>
            {execution && (
              <span
                className={`badge ${
                  execution.status === 'completed'
                    ? 'badge-success'
                    : execution.status === 'awaiting_approval'
                      ? 'badge-warning'
                      : 'badge-danger'
                }`}
              >
                {execution.status} • {execution.durationMs} ms
              </span>
            )}
          </div>

          {!execution ? (
            <div className="empty-state">
              <Bot size={28} />
              <span>
                Select an agent and submit a request to inspect tool calls,
                approval gates, and the synthesized response.
              </span>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
              {execution.status === 'awaiting_approval' &&
                execution.pendingApproval && (
                  <div className="alert alert-warning" style={{ marginBottom: 0 }}>
                    <ShieldAlert size={18} style={{ flexShrink: 0 }} />
                    <div style={{ flex: 1 }}>
                      <div style={{ fontWeight: 600, marginBottom: '6px' }}>
                        Approval Required: {execution.pendingApproval.toolName}
                      </div>
                      <pre
                        style={{
                          margin: '0 0 10px',
                          padding: '8px',
                          borderRadius: '6px',
                          backgroundColor: 'var(--bg-canvas)',
                          fontSize: '12px',
                          overflowX: 'auto',
                        }}
                      >
                        {JSON.stringify(
                          execution.pendingApproval.arguments,
                          null,
                          2
                        )}
                      </pre>
                      <div style={{ display: 'flex', gap: '8px' }}>
                        <button
                          type="button"
                          className="btn btn-success btn-sm"
                          disabled={approving}
                          onClick={() => handleApproval(true)}
                        >
                          <CheckCircle2 size={14} />
                          {approving ? 'Executing...' : 'Approve & Execute'}
                        </button>
                        <button
                          type="button"
                          className="btn btn-danger btn-sm"
                          disabled={approving}
                          onClick={() => handleApproval(false)}
                        >
                          <XCircle size={14} />
                          Decline
                        </button>
                      </div>
                    </div>
                  </div>
                )}

              {execution.steps?.length > 0 && (
                <div>
                  <div
                    style={{
                      fontSize: '12px',
                      fontWeight: 600,
                      color: 'var(--text-secondary)',
                      marginBottom: '8px',
                    }}
                  >
                    Tool Steps ({execution.steps.length})
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                    {execution.steps.map((step) => (
                      <div
                        key={step.stepNumber}
                        style={{
                          padding: '8px 10px',
                          borderRadius: '8px',
                          backgroundColor: 'var(--bg-elevated)',
                          border: '1px solid var(--border-subtle)',
                          fontSize: '12px',
                        }}
                      >
                        <div
                          style={{
                            display: 'flex',
                            justifyContent: 'space-between',
                            alignItems: 'center',
                          }}
                        >
                          <span className="mono" style={{ fontWeight: 600 }}>
                            Step {step.stepNumber}: {step.toolName}
                          </span>
                          <span className="badge badge-neutral">
                            {step.status} ({step.durationMs} ms)
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              <div
                className="markdown-body"
                style={{
                  padding: '12px',
                  borderRadius: '10px',
                  backgroundColor: 'var(--bg-elevated)',
                  border: '1px solid var(--border-subtle)',
                }}
              >
                <ReactMarkdown remarkPlugins={[remarkGfm]}>
                  {execution.answer || ''}
                </ReactMarkdown>
              </div>

              {execution.sources?.length > 0 && (
                <div>
                  <div
                    style={{
                      fontSize: '12px',
                      fontWeight: 600,
                      color: 'var(--text-secondary)',
                      marginBottom: '6px',
                    }}
                  >
                    Retrieved Sources ({execution.sources.length})
                  </div>
                  <div className="sources-grid">
                    {execution.sources.map((src, i) => (
                      <SourceCard key={i} source={src} />
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
