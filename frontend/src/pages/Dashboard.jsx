import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  Activity,
  AlertTriangle,
  Bot,
  CheckCircle2,
  Database,
  FileText,
  Layers,
  Loader2,
  MessageSquare,
  RefreshCw,
  Server,
} from 'lucide-react';
import { api } from '../services/api';

const STATUS_BADGE = {
  indexed: 'badge-success',
  completed: 'badge-success',
  approved: 'badge-success',
  running: 'badge-blue',
  'in-progress': 'badge-blue',
  processing: 'badge-warning',
  pending: 'badge-warning',
  awaiting_approval: 'badge-warning',
  failed: 'badge-danger',
  rejected: 'badge-danger',
};

export function Dashboard({ addToast }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadDashboard = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await api.getDashboard();
      setData(response);
    } catch (err) {
      setError(err.message);
      addToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  if (loading && !data) {
    return (
      <div className="empty-state">
        <Loader2 size={28} className="spin" />
        <span>Loading platform telemetry...</span>
      </div>
    );
  }

  const stats = data?.stats || {
    totalDocuments: 0,
    indexedDocuments: 0,
    totalChunks: 0,
    totalConversations: 0,
    totalAgentExecutions: 0,
    completedTasks: 0,
    pendingTasks: 0,
  };
  const dbStatus = data?.connectionStatus?.database;
  const geminiStatus = data?.connectionStatus?.gemini;
  const activities = data?.recentActivities || [];

  return (
    <div>
      {error && (
        <div className="alert alert-danger">
          <AlertTriangle size={18} style={{ flexShrink: 0 }} />
          <div>
            <strong>Dashboard Error:</strong> {error}
          </div>
        </div>
      )}

      {(!dbStatus?.connected || !geminiStatus?.configured) && (
        <div className="alert alert-warning">
          <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
          <div>
            <strong>Configuration Required:</strong>{' '}
            {!dbStatus?.connected && (
              <span>
                MongoDB Atlas is not connected (
                {dbStatus?.lastError || 'set MONGODB_URI in backend/.env'}).{' '}
              </span>
            )}
            {!geminiStatus?.configured && (
              <span>
                Gemini API key is not configured (set GEMINI_API_KEY in
                backend/.env).
              </span>
            )}
          </div>
        </div>
      )}

      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: '18px',
          flexWrap: 'wrap',
          gap: '12px',
        }}
      >
        <div>
          <h2 style={{ margin: 0, fontSize: '20px' }}>Platform Overview</h2>
          <p style={{ margin: '4px 0 0', color: 'var(--text-secondary)' }}>
            Live metrics from MongoDB Atlas, RAG ingestion, and Gemini agent runs.
          </p>
        </div>

        <button
          type="button"
          className="btn btn-secondary"
          onClick={loadDashboard}
          disabled={loading}
        >
          <RefreshCw size={15} className={loading ? 'spin' : ''} />
          Refresh
        </button>
      </div>

      <div className="grid-stats">
        <div className="stat-card">
          <div className="stat-card-top">
            <span>Total Documents</span>
            <FileText size={18} style={{ color: 'var(--accent-blue)' }} />
          </div>
          <div className="stat-value">{stats.totalDocuments}</div>
          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
            {stats.indexedDocuments} indexed
          </span>
        </div>

        <div className="stat-card">
          <div className="stat-card-top">
            <span>Document Chunks</span>
            <Layers size={18} style={{ color: 'var(--accent-purple)' }} />
          </div>
          <div className="stat-value">{stats.totalChunks}</div>
          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
            Vector embeddings stored
          </span>
        </div>

        <div className="stat-card">
          <div className="stat-card-top">
            <span>Conversations</span>
            <MessageSquare size={18} style={{ color: 'var(--accent-blue)' }} />
          </div>
          <div className="stat-value">{stats.totalConversations}</div>
          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
            General, RAG & Agent chats
          </span>
        </div>

        <div className="stat-card">
          <div className="stat-card-top">
            <span>Agent Executions</span>
            <Bot size={18} style={{ color: 'var(--accent-purple)' }} />
          </div>
          <div className="stat-value">{stats.totalAgentExecutions}</div>
          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
            Function-calling runs logged
          </span>
        </div>

        <div className="stat-card">
          <div className="stat-card-top">
            <span>Completed Tasks</span>
            <CheckCircle2 size={18} style={{ color: 'var(--status-success)' }} />
          </div>
          <div className="stat-value">{stats.completedTasks}</div>
          <span style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
            {stats.pendingTasks} active / pending
          </span>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <Activity size={17} style={{ color: 'var(--accent-blue)' }} />
              Recent Activity
            </h3>
            <Link to="/logs" className="btn btn-secondary btn-sm">
              View All Logs
            </Link>
          </div>

          {activities.length === 0 ? (
            <div className="empty-state" style={{ padding: '24px' }}>
              <Activity size={26} />
              <span>
                No recorded activity yet. Upload a document or run an AI agent
                to populate real-time activity.
              </span>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {activities.map((item) => (
                <div
                  key={item.id}
                  style={{
                    padding: '10px 12px',
                    borderRadius: '10px',
                    backgroundColor: 'var(--bg-elevated)',
                    border: '1px solid var(--border-subtle)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div
                      style={{
                        fontWeight: 600,
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {item.title}
                    </div>
                    <div
                      style={{
                        fontSize: '12px',
                        color: 'var(--text-secondary)',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                      }}
                    >
                      {item.detail}
                    </div>
                  </div>
                  <span
                    className={`badge ${
                      STATUS_BADGE[item.status] || 'badge-neutral'
                    }`}
                  >
                    {item.status}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <Server size={17} style={{ color: 'var(--accent-purple)' }} />
              System & Service Status
            </h3>
            <Link to="/settings" className="btn btn-secondary btn-sm">
              Settings
            </Link>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 12px',
                borderRadius: '10px',
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Database size={16} style={{ color: 'var(--accent-blue)' }} />
                <div>
                  <div style={{ fontWeight: 600 }}>MongoDB Atlas</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                    {dbStatus?.stateLabel || 'unknown'}
                  </div>
                </div>
              </div>
              <span
                className={`badge ${
                  dbStatus?.connected ? 'badge-success' : 'badge-warning'
                }`}
              >
                {dbStatus?.connected ? 'Connected' : 'Disconnected'}
              </span>
            </div>

            <div
              style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                padding: '10px 12px',
                borderRadius: '10px',
                backgroundColor: 'var(--bg-elevated)',
                border: '1px solid var(--border-subtle)',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <Bot size={16} style={{ color: 'var(--accent-purple)' }} />
                <div>
                  <div style={{ fontWeight: 600 }}>Google Gemini SDK</div>
                  <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                    Model: {geminiStatus?.model || 'Not set'} • Embedding:{' '}
                    {geminiStatus?.embeddingModel || 'Not set'} (
                    {geminiStatus?.embeddingDimension || '?'}d)
                  </div>
                </div>
              </div>
              <span
                className={`badge ${
                  geminiStatus?.configured ? 'badge-success' : 'badge-warning'
                }`}
              >
                {geminiStatus?.configured ? 'Configured' : 'Missing Key'}
              </span>
            </div>

            <div
              style={{
                display: 'flex',
                gap: '10px',
                marginTop: '6px',
                flexWrap: 'wrap',
              }}
            >
              <Link to="/knowledge-base" className="btn btn-primary btn-sm">
                Upload Document
              </Link>
              <Link to="/chat" className="btn btn-purple btn-sm">
                Open AI Assistant
              </Link>
              <Link to="/agents" className="btn btn-secondary btn-sm">
                Run AI Agent
              </Link>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
