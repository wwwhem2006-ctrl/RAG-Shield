import { useCallback, useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  CheckSquare,
  Eye,
  FileText,
  Loader2,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UploadCloud,
} from 'lucide-react';
import { api } from '../services/api';
import { ClassificationBadge } from '../components/ClassificationBadge';
import { EvidenceModal } from '../components/EvidenceModal';

export function VerificationResults({
  selectedDocIds,
  setSelectedDocIds,
  acknowledgedRiskWarning,
  setAcknowledgedRiskWarning,
  addToast,
}) {
  const navigate = useNavigate();
  const [documents, setDocuments] = useState([]);
  const [summary, setSummary] = useState({ total: 0, verified: 0, unverified: 0, suspicious: 0 });
  const [loading, setLoading] = useState(true);
  const [evidenceData, setEvidenceData] = useState(null);
  const [loadingEvidenceId, setLoadingEvidenceId] = useState(null);
  const [verifyingId, setVerifyingId] = useState(null);

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listDocuments();
      setDocuments(res.documents || []);
      setSummary(res.summary || { total: 0, verified: 0, unverified: 0, suspicious: 0 });
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  const toggleDoc = (id) => {
    setSelectedDocIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectAll = () => {
    setSelectedDocIds(documents.map((d) => d._id));
  };

  const selectVerifiedOnly = () => {
    setSelectedDocIds(documents.filter((d) => d.classification === 'verified').map((d) => d._id));
  };

  const includeClassification = (targetClass) => {
    const idsToAdd = documents
      .filter((d) => d.classification === targetClass)
      .map((d) => d._id);
    setSelectedDocIds((prev) => Array.from(new Set([...prev, ...idsToAdd])));
  };

  const clearSelection = () => {
    setSelectedDocIds([]);
  };

  const handleViewEvidence = async (docId) => {
    setLoadingEvidenceId(docId);
    try {
      const res = await api.getDocumentEvidence(docId);
      setEvidenceData(res);
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setLoadingEvidenceId(null);
    }
  };

  const handleReverify = async (docId) => {
    setVerifyingId(docId);
    try {
      await api.reverifyDocument(docId, false);
      addToast('Document verification updated.', 'success');
      await loadDocuments();
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setVerifyingId(null);
    }
  };

  const selectedDocs = documents.filter((d) => selectedDocIds.includes(d._id));
  const hasUntrustedSelected = selectedDocs.some(
    (d) => d.classification === 'unverified' || d.classification === 'suspicious'
  );

  const canProceed =
    selectedDocs.length > 0 && (!hasUntrustedSelected || acknowledgedRiskWarning);

  const handleProceedToChat = () => {
    if (selectedDocs.length === 0) {
      addToast('Select at least one document to proceed to AI Chat.', 'error');
      return;
    }
    if (hasUntrustedSelected && !acknowledgedRiskWarning) {
      addToast('Please acknowledge the risk warning before continuing with unverified or suspicious documents.', 'error');
      return;
    }
    navigate('/chat');
  };

  if (loading && documents.length === 0) {
    return (
      <div className="empty-state">
        <Loader2 size={28} className="spin" style={{ color: 'var(--accent-cyan)' }} />
        <span>Loading verification results...</span>
      </div>
    );
  }

  return (
    <div>
      {/* Summary Metrics */}
      <div className="grid-stats">
        <div className="stat-card">
          <div className="stat-card-top">
            <span>Total Uploaded</span>
            <FileText size={17} style={{ color: 'var(--accent-cyan)' }} />
          </div>
          <div className="stat-value">{summary.total}</div>
        </div>
        <div className="stat-card">
          <div className="stat-card-top">
            <span>Verified</span>
            <ShieldCheck size={17} style={{ color: 'var(--status-verified)' }} />
          </div>
          <div className="stat-value" style={{ color: 'var(--status-verified)' }}>
            {summary.verified}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-card-top">
            <span>Unverified</span>
            <AlertTriangle size={17} style={{ color: 'var(--status-unverified)' }} />
          </div>
          <div className="stat-value" style={{ color: 'var(--status-unverified)' }}>
            {summary.unverified}
          </div>
        </div>
        <div className="stat-card">
          <div className="stat-card-top">
            <span>Suspicious</span>
            <ShieldAlert size={17} style={{ color: 'var(--status-suspicious)' }} />
          </div>
          <div className="stat-value" style={{ color: 'var(--status-suspicious)' }}>
            {summary.suspicious}
          </div>
        </div>
      </div>

      {/* Document Selection Controls & Proceed to AI Chat */}
      <div className="card" style={{ marginBottom: '20px' }}>
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '12px',
          }}
        >
          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap' }}>
            <button type="button" className="btn btn-secondary btn-sm" onClick={selectAll}>
              <CheckSquare size={14} />
              Select All
            </button>
            <button type="button" className="btn btn-cyan btn-sm" onClick={selectVerifiedOnly}>
              <ShieldCheck size={14} />
              Select Verified Only
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => includeClassification('unverified')}
            >
              Include Unverified
            </button>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => includeClassification('suspicious')}
            >
              Include Suspicious
            </button>
            {selectedDocIds.length > 0 && (
              <button type="button" className="btn btn-secondary btn-sm" onClick={clearSelection}>
                Clear ({selectedDocIds.length})
              </button>
            )}
          </div>

          <button
            type="button"
            className="btn btn-lime"
            disabled={!canProceed}
            onClick={handleProceedToChat}
          >
            Proceed to AI Chat ({selectedDocs.length})
            <ArrowRight size={16} />
          </button>
        </div>

        {hasUntrustedSelected && (
          <div className="alert alert-warning" style={{ marginTop: '14px', marginBottom: 0 }}>
            <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: '2px' }} />
            <div style={{ flex: 1 }}>
              <div style={{ fontWeight: 600 }}>
                Warning: Selected documents contain unverified or potentially manipulated information. AI answers may reflect this content.
              </div>
              <label
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '8px',
                  marginTop: '8px',
                  cursor: 'pointer',
                  fontWeight: 600,
                }}
              >
                <input
                  type="checkbox"
                  checked={acknowledgedRiskWarning}
                  onChange={(e) => setAcknowledgedRiskWarning(e.target.checked)}
                />
                I acknowledge this warning and want to continue with the selected documents.
              </label>
            </div>
          </div>
        )}
      </div>

      {/* Results List */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            <ShieldCheck size={17} style={{ color: 'var(--accent-cyan)' }} />
            Document Verification Results ({documents.length})
          </h3>
          <div style={{ display: 'flex', gap: '8px' }}>
            <Link to="/upload" className="btn btn-primary btn-sm">
              <UploadCloud size={14} />
              Upload More
            </Link>
            <button type="button" className="btn btn-secondary btn-sm" onClick={loadDocuments}>
              <RefreshCw size={14} />
              Refresh
            </button>
          </div>
        </div>

        {documents.length === 0 ? (
          <div className="empty-state">
            <UploadCloud size={30} style={{ color: 'var(--accent-cyan)' }} />
            <span>No documents found. Upload PDFs first to run verification.</span>
            <Link to="/upload" className="btn btn-lime btn-sm">
              Go to Document Upload
            </Link>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th style={{ width: '42px' }}>Select</th>
                  <th>Document</th>
                  <th>Pages</th>
                  <th>Classification</th>
                  <th>Verification Summary</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {documents.map((doc) => {
                  const checked = selectedDocIds.includes(doc._id);
                  return (
                    <tr key={doc._id}>
                      <td>
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleDoc(doc._id)}
                          aria-label={`Select ${doc.originalName}`}
                        />
                      </td>
                      <td>
                        <div style={{ fontWeight: 600 }}>{doc.originalName}</div>
                        <div className="mono" style={{ fontSize: '11px', color: 'var(--text-muted)' }}>
                          SHA-256: {doc.sha256Fingerprint?.slice(0, 16)}...
                        </div>
                      </td>
                      <td>{doc.pageCount ?? '—'}</td>
                      <td>
                        <ClassificationBadge classification={doc.classification} />
                      </td>
                      <td style={{ maxWidth: '380px', color: 'var(--text-secondary)' }}>
                        {doc.verificationSummary?.shortExplanation || 'Pending verification'}
                      </td>
                      <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                        <button
                          type="button"
                          className="btn btn-cyan btn-sm"
                          style={{ marginRight: '6px' }}
                          onClick={() => handleViewEvidence(doc._id)}
                          disabled={loadingEvidenceId === doc._id}
                        >
                          {loadingEvidenceId === doc._id ? (
                            <Loader2 size={13} className="spin" />
                          ) : (
                            <Eye size={13} />
                          )}
                          View Evidence
                        </button>
                        <button
                          type="button"
                          className="btn btn-secondary btn-sm"
                          onClick={() => handleReverify(doc._id)}
                          disabled={verifyingId === doc._id}
                        >
                          <RefreshCw size={13} className={verifyingId === doc._id ? 'spin' : ''} />
                          Re-verify
                        </button>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <EvidenceModal data={evidenceData} onClose={() => setEvidenceData(null)} />
    </div>
  );
}
