import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  BarChart3,
  FileText,
  Loader2,
  MessageSquare,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import { api } from '../services/api';
import { ClassificationBadge } from '../components/ClassificationBadge';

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
        <Loader2 size={28} className="spin" style={{ color: 'var(--accent-cyan)' }} />
        <span>Loading security overview...</span>
      </div>
    );
  }

  const stats = data?.stats || {
    totalDocuments: 0,
    verifiedDocuments: 0,
    unverifiedDocuments: 0,
    suspiciousDocuments: 0,
    pendingDocuments: 0,
    totalChunks: 0,
    totalConversations: 0,
    trustedReferencesCount: 0,
  };

  const recentDocuments = data?.recentDocuments || [];
  const recentConversations = data?.recentConversations || [];

  return (
    <div>
      {error && (
        <div className="alert alert-danger">
          <AlertTriangle size={18} style={{ flexShrink: 0 }} />
          <span>{error}</span>
        </div>
      )}

      {/* Hero Action Banner */}
      <div
        className="card"
        style={{
          marginBottom: '20px',
          background:
            'linear-gradient(135deg, rgba(0, 123, 255, 0.16) 0%, rgba(16, 30, 45, 0.96) 55%, rgba(0, 212, 255, 0.12) 100%)',
          borderColor: 'rgba(0, 212, 255, 0.3)',
        }}
      >
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '16px',
          }}
        >
          <div style={{ maxWidth: '680px' }}>
            <div style={{ fontSize: '12px', fontWeight: 700, color: 'var(--accent-cyan)', letterSpacing: '0.06em', textTransform: 'uppercase' }}>
              Trusted Documents • Verified Evidence • Reliable AI Answers
            </div>
            <h2 style={{ margin: '6px 0 8px', fontSize: '22px' }}>
              Protect Your Knowledge Base Against Poisoned Documents
            </h2>
            <p style={{ margin: 0, color: 'var(--text-secondary)' }}>
              Upload multiple PDFs, verify cryptographic fingerprints and authoritative references, inspect side-by-side tampering proof, and chat across verified or user-selected documents in 6+ languages.
            </p>
          </div>

          <div style={{ display: 'flex', gap: '10px', flexWrap: 'wrap' }}>
            <Link to="/upload" className="btn btn-lime">
              <UploadCloud size={17} />
              Upload Documents
            </Link>
            <Link to="/verification" className="btn btn-cyan">
              <ShieldCheck size={17} />
              Verification Results
            </Link>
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
        </div>
      </div>

      {/* Verification Summary Cards */}
      <div className="grid-stats">
        <div className="stat-card">
          <div className="stat-card-top">
            <span>Total Uploaded</span>
            <FileText size={18} style={{ color: 'var(--accent-cyan)' }} />
          </div>
          <div className="stat-value">{stats.totalDocuments}</div>
          <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
            {stats.trustedReferencesCount} trusted reference(s) registered
          </span>
        </div>

        <div className="stat-card">
          <div className="stat-card-top">
            <span>Verified Documents</span>
            <ShieldCheck size={18} style={{ color: 'var(--status-verified)' }} />
          </div>
          <div className="stat-value" style={{ color: 'var(--status-verified)' }}>
            {stats.verifiedDocuments}
          </div>
          <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
            Authenticated &amp; intact
          </span>
        </div>

        <div className="stat-card">
          <div className="stat-card-top">
            <span>Unverified Documents</span>
            <AlertTriangle size={18} style={{ color: 'var(--status-unverified)' }} />
          </div>
          <div className="stat-value" style={{ color: 'var(--status-unverified)' }}>
            {stats.unverifiedDocuments}
          </div>
          <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
            {stats.pendingDocuments > 0
              ? `${stats.pendingDocuments} awaiting verification`
              : 'Insufficient source proof'}
          </span>
        </div>

        <div className="stat-card">
          <div className="stat-card-top">
            <span>Suspicious Documents</span>
            <ShieldAlert size={18} style={{ color: 'var(--status-suspicious)' }} />
          </div>
          <div className="stat-value" style={{ color: 'var(--status-suspicious)' }}>
            {stats.suspiciousDocuments}
          </div>
          <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
            Tampering or conflicts flagged
          </span>
        </div>

        <div className="stat-card">
          <div className="stat-card-top">
            <span>AI Conversations</span>
            <MessageSquare size={18} style={{ color: 'var(--accent-blue)' }} />
          </div>
          <div className="stat-value">{stats.totalConversations}</div>
          <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
            {stats.totalChunks} indexed knowledge chunks
          </span>
        </div>
      </div>

      {/* Recent Documents & Recent Conversations */}
      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <ShieldCheck size={17} style={{ color: 'var(--accent-cyan)' }} />
              Recent Documents &amp; Verification Summary
            </h3>
            <Link to="/verification" className="btn btn-secondary btn-sm">
              View All <ArrowRight size={13} />
            </Link>
          </div>

          {recentDocuments.length === 0 ? (
            <div className="empty-state" style={{ padding: '26px' }}>
              <UploadCloud size={28} style={{ color: 'var(--accent-cyan)' }} />
              <span>No documents uploaded yet. Upload PDFs to begin verification.</span>
              <Link to="/upload" className="btn btn-lime btn-sm">
                Upload PDFs
              </Link>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {recentDocuments.map((doc) => (
                <div
                  key={doc._id}
                  style={{
                    padding: '11px 13px',
                    borderRadius: '10px',
                    backgroundColor: '#07131f',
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
                      {doc.originalName}
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                      {doc.pageCount ?? '—'} page(s) •{' '}
                      {doc.verificationSummary?.shortExplanation || 'Awaiting verification'}
                    </div>
                  </div>
                  <ClassificationBadge classification={doc.classification} />
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="card">
          <div className="card-header">
            <h3 className="card-title">
              <MessageSquare size={17} style={{ color: 'var(--accent-lime)' }} />
              Recent Conversations
            </h3>
            <Link to="/chat" className="btn btn-secondary btn-sm">
              Open AI Chat <ArrowRight size={13} />
            </Link>
          </div>

          {recentConversations.length === 0 ? (
            <div className="empty-state" style={{ padding: '26px' }}>
              <MessageSquare size={28} style={{ color: 'var(--accent-blue)' }} />
              <span>No conversations yet. Verify documents and proceed to AI Chat.</span>
              <Link to="/evaluation" className="btn btn-cyan btn-sm">
                <BarChart3 size={14} />
                View HackNorth Evaluation
              </Link>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
              {recentConversations.map((conv) => (
                <Link
                  key={conv._id}
                  to="/chat"
                  style={{
                    padding: '11px 13px',
                    borderRadius: '10px',
                    backgroundColor: '#07131f',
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
                      {conv.title}
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                      {conv.selectedDocsCount} document(s) • {conv.messageCount} messages
                    </div>
                  </div>
                  <span className="badge badge-cyan">{conv.mode?.toUpperCase()}</span>
                </Link>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
