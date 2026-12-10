import { useCallback, useEffect, useState } from 'react';
import {
  AlertCircle,
  Bot,
  Cpu,
  Database,
  Loader2,
  Sliders,
} from 'lucide-react';
import { api } from '../services/api';

const ConfigRow = ({ label, value }) => (
  <div
    style={{
      display: 'flex',
      justifyContent: 'space-between',
      alignItems: 'center',
      padding: '9px 0',
      borderBottom: '1px solid var(--border-subtle)',
      gap: '12px',
    }}
  >
    <span style={{ color: 'var(--text-secondary)' }}>{label}</span>
    <span className="mono" style={{ fontWeight: 500, textAlign: 'right' }}>
      {value ?? '—'}
    </span>
  </div>
);

export function Settings({ addToast }) {
  const [settings, setSettings] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const loadSettings = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.getSettings();
      setSettings(res.settings);
    } catch (err) {
      setError(err.message);
      addToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    loadSettings();
  }, [loadSettings]);

  if (loading && !settings) {
    return (
      <div className="empty-state">
        <Loader2 size={24} className="spin" />
        <span>Loading runtime configuration...</span>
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

      <div className="alert alert-info">
        <Sliders size={18} style={{ flexShrink: 0 }} />
        <span>
          Secret credentials (such as <code>GEMINI_API_KEY</code> and{' '}
          <code>MONGODB_URI</code>) are stored strictly in{' '}
          <code>backend/.env</code> and are never exposed to the browser.
        </span>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <Cpu size={17} style={{ color: 'var(--accent-blue)' }} />
              Application & Domain
            </h3>
          </div>
          <ConfigRow
            label="Application Name"
            value={settings?.application?.appName}
          />
          <ConfigRow
            label="Active Domain"
            value={settings?.application?.domainName}
          />
          <ConfigRow
            label="Tagline"
            value={settings?.application?.appTagline}
          />
          <div style={{ marginTop: '12px', color: 'var(--text-secondary)', fontSize: '13px' }}>
            {settings?.application?.description}
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <Bot size={17} style={{ color: 'var(--accent-purple)' }} />
              Google Gemini Configuration
            </h3>
            <span
              className={`badge ${
                settings?.ai?.configured ? 'badge-success' : 'badge-warning'
              }`}
            >
              {settings?.ai?.configured ? 'API Key Configured' : 'API Key Missing'}
            </span>
          </div>
          <ConfigRow label="Chat / Agent Model" value={settings?.ai?.model} />
          <ConfigRow
            label="Embedding Model"
            value={settings?.ai?.embeddingModel}
          />
          <ConfigRow
            label="Embedding Dimension"
            value={settings?.ai?.embeddingDimension}
          />
          <ConfigRow
            label="Supported Dimensions"
            value={settings?.ai?.supportedDimensions?.join(', ')}
          />
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <Database size={17} style={{ color: 'var(--accent-blue)' }} />
              RAG Retrieval & Vector Store
            </h3>
            <span
              className={`badge ${
                settings?.database?.connected
                  ? 'badge-success'
                  : 'badge-warning'
              }`}
            >
              {settings?.database?.connected ? 'Connected' : 'Disconnected'}
            </span>
          </div>
          <ConfigRow
            label="Vector Index Name"
            value={settings?.retrieval?.vectorIndexName}
          />
          <ConfigRow
            label="Chunk Size (chars)"
            value={settings?.retrieval?.chunkSize}
          />
          <ConfigRow
            label="Chunk Overlap (chars)"
            value={settings?.retrieval?.chunkOverlap}
          />
          <ConfigRow
            label="Top-K Chunks"
            value={settings?.retrieval?.topK}
          />
          <ConfigRow
            label="Min Similarity Score"
            value={settings?.retrieval?.minSimilarityScore}
          />
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <Sliders size={17} style={{ color: 'var(--accent-purple)' }} />
              Agent Execution Limits & Tools
            </h3>
          </div>
          <ConfigRow
            label="Max Tool Iterations"
            value={settings?.agent?.maxSteps}
          />
          <div style={{ marginTop: '12px' }}>
            <div
              style={{
                fontSize: '12px',
                fontWeight: 600,
                color: 'var(--text-secondary)',
                marginBottom: '8px',
              }}
            >
              Registered Tools
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
              {settings?.agent?.registeredTools?.map((tool) => (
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
                    <span
                      className={`badge ${
                        tool.requiresApproval ? 'badge-warning' : 'badge-neutral'
                      }`}
                    >
                      {tool.requiresApproval ? 'Approval Gated' : 'Auto'}
                    </span>
                  </div>
                  <div style={{ color: 'var(--text-secondary)', marginTop: '2px' }}>
                    {tool.description}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
