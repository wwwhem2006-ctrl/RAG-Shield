import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  Database,
  Eye,
  FileCheck2,
  Loader2,
  MessageSquare,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Upload,
} from 'lucide-react';
import { api } from '../services/api';
import { ClassificationBadge } from '../components/ClassificationBadge';
import { EvidenceModal } from '../components/EvidenceModal';

export function DocumentLibrary({ setSelectedDocIds, addToast }) {
  const navigate = useNavigate();
  const [documents, setDocuments] = useState([]);
  const [references, setReferences] = useState([]);
  const [loading, setLoading] = useState(true);
  const [filterClass, setFilterClass] = useState('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [evidenceData, setEvidenceData] = useState(null);
  const [showAddRef, setShowAddRef] = useState(false);

  // Add Trusted Reference form state
  const [refTitle, setRefTitle] = useState('');
  const [refPublisher, setRefPublisher] = useState('');
  const [refUrl, setRefUrl] = useState('');
  const [refVersion, setRefVersion] = useState('1.0');
  const [refFile, setRefFile] = useState(null);
  const [submittingRef, setSubmittingRef] = useState(false);

  const replaceInputRef = useRef(null);
  const [replacingDocId, setReplacingDocId] = useState(null);

  const loadLibrary = useCallback(async () => {
    setLoading(true);
    try {
      const [docsRes, refsRes] = await Promise.all([
        api.listDocuments({
          ...(filterClass !== 'all' ? { classification: filterClass } : {}),
          ...(searchQuery.trim() ? { q: searchQuery.trim() } : {}),
        }),
        api.listTrustedReferences(),
      ]);
      setDocuments(docsRes.documents || []);
      setReferences(refsRes.references || []);
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [filterClass, searchQuery, addToast]);

  useEffect(() => {
    loadLibrary();
  }, [loadLibrary]);

  const handleDelete = async (doc) => {
    try {
      await api.deleteDocument(doc._id);
      setDocuments((prev) => prev.filter((d) => d._id !== doc._id));
      addToast(`Deleted "${doc.originalName}".`, 'success');
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const handleReverify = async (id) => {
    try {
      await api.reverifyDocument(id, false);
      addToast('Document re-verified.', 'success');
      await loadLibrary();
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const handleReplaceFile = async (file) => {
    if (!replacingDocId || !file) return;
    try {
      await api.replaceDocument(replacingDocId, file, false);
      addToast('Document replaced and re-verified.', 'success');
      await loadLibrary();
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setReplacingDocId(null);
    }
  };

  const handleViewEvidence = async (id) => {
    try {
      const res = await api.getDocumentEvidence(id);
      setEvidenceData(res);
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  const handleRegisterReference = async (e) => {
    e.preventDefault();
    if (!refFile) {
      addToast('Please select the authentic official PDF file to register.', 'error');
      return;
    }
    setSubmittingRef(true);
    try {
      const formData = new FormData();
      formData.append('file', refFile);
      formData.append('title', refTitle);
      formData.append('publisher', refPublisher);
      formData.append('officialSourceUrl', refUrl);
      formData.append('version', refVersion);

      await api.registerTrustedReference(formData);
      addToast('Trusted reference registered successfully.', 'success');
      setShowAddRef(false);
      setRefTitle('');
      setRefPublisher('');
      setRefUrl('');
      setRefVersion('1.0');
      setRefFile(null);
      await loadLibrary();
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setSubmittingRef(false);
    }
  };

  const handleDeleteRef = async (id) => {
    try {
      await api.deleteTrustedReference(id);
      setReferences((prev) => prev.filter((r) => r._id !== id));
      addToast('Trusted reference removed.', 'success');
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <input
        ref={replaceInputRef}
        type="file"
        accept=".pdf,.txt"
        style={{ display: 'none' }}
        onChange={(e) => {
          handleReplaceFile(e.target.files?.[0]);
          e.target.value = '';
        }}
      />

      {/* Uploaded Documents Filter & Table */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            <FileCheck2 size={17} style={{ color: 'var(--accent-cyan)' }} />
            Uploaded Document Library ({documents.length})
          </h3>

          <div style={{ display: 'flex', gap: '8px', flexWrap: 'wrap', alignItems: 'center' }}>
            <div style={{ position: 'relative' }}>
              <Search size={14} style={{ position: 'absolute', left: '10px', top: '10px', color: 'var(--text-muted)' }} />
              <input
                type="text"
                className="input"
                placeholder="Search document..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{ paddingLeft: '30px', width: '210px' }}
              />
            </div>

            <select
              className="select"
              style={{ width: 'auto' }}
              value={filterClass}
              onChange={(e) => setFilterClass(e.target.value)}
            >
              <option value="all">All Classifications</option>
              <option value="verified">Verified</option>
              <option value="unverified">Unverified</option>
              <option value="suspicious">Suspicious</option>
              <option value="pending">Pending</option>
            </select>

            <button type="button" className="btn btn-secondary btn-sm" onClick={loadLibrary}>
              <RefreshCw size={14} className={loading ? 'spin' : ''} />
              Refresh
            </button>
          </div>
        </div>

        {loading && documents.length === 0 ? (
          <div className="empty-state">
            <Loader2 size={24} className="spin" />
            <span>Loading library...</span>
          </div>
        ) : documents.length === 0 ? (
          <div className="empty-state">
            <span>No documents match the current filter.</span>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Document</th>
                  <th>Pages</th>
                  <th>Classification</th>
                  <th>Uploaded</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {documents.map((doc) => (
                  <tr key={doc._id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{doc.originalName}</div>
                      <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                        {doc.verificationSummary?.shortExplanation || '—'}
                      </div>
                    </td>
                    <td>{doc.pageCount ?? '—'}</td>
                    <td>
                      <ClassificationBadge classification={doc.classification} />
                    </td>
                    <td style={{ color: 'var(--text-secondary)', fontSize: '12px' }}>
                      {new Date(doc.createdAt).toLocaleString()}
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button
                        type="button"
                        className="btn btn-cyan btn-sm"
                        style={{ marginRight: '6px' }}
                        onClick={() => handleViewEvidence(doc._id)}
                      >
                        <Eye size={13} />
                        Evidence
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ marginRight: '6px' }}
                        onClick={() => handleReverify(doc._id)}
                      >
                        <RefreshCw size={13} />
                        Re-verify
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ marginRight: '6px' }}
                        onClick={() => {
                          setReplacingDocId(doc._id);
                          replaceInputRef.current?.click();
                        }}
                      >
                        <Upload size={13} />
                        Replace
                      </button>
                      <button
                        type="button"
                        className="btn btn-lime btn-sm"
                        style={{ marginRight: '6px' }}
                        onClick={() => {
                          setSelectedDocIds([doc._id]);
                          navigate('/chat');
                        }}
                      >
                        <MessageSquare size={13} />
                        Chat
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => handleDelete(doc)}
                      >
                        <Trash2 size={13} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Trusted Document Registry */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            <Database size={17} style={{ color: 'var(--status-verified)' }} />
            Trusted Document Registry ({references.length})
          </h3>
          <button
            type="button"
            className="btn btn-lime btn-sm"
            onClick={() => setShowAddRef((prev) => !prev)}
          >
            <Plus size={14} />
            Register Authenticated Reference
          </button>
        </div>

        {showAddRef && (
          <form
            onSubmit={handleRegisterReference}
            style={{
              padding: '16px',
              borderRadius: '12px',
              backgroundColor: '#07131f',
              border: '1px solid var(--border-strong)',
              marginBottom: '16px',
              display: 'flex',
              flexDirection: 'column',
              gap: '12px',
            }}
          >
            <div className="grid-2" style={{ gap: '12px' }}>
              <div>
                <label style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Official Title</label>
                <input
                  type="text"
                  className="input"
                  value={refTitle}
                  onChange={(e) => setRefTitle(e.target.value)}
                  placeholder="e.g., College Academic Regulations 2026"
                  required
                />
              </div>
              <div>
                <label style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Authorized Publisher</label>
                <input
                  type="text"
                  className="input"
                  value={refPublisher}
                  onChange={(e) => setRefPublisher(e.target.value)}
                  placeholder="e.g., Academic Senate"
                  required
                />
              </div>
              <div>
                <label style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Official Source URL</label>
                <input
                  type="url"
                  className="input"
                  value={refUrl}
                  onChange={(e) => setRefUrl(e.target.value)}
                  placeholder="https://university.edu/regulations.pdf"
                  required
                />
              </div>
              <div>
                <label style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Version</label>
                <input
                  type="text"
                  className="input"
                  value={refVersion}
                  onChange={(e) => setRefVersion(e.target.value)}
                  placeholder="1.0"
                />
              </div>
            </div>
            <div>
              <label style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>Authentic Reference PDF</label>
              <input
                type="file"
                accept=".pdf"
                className="input"
                onChange={(e) => setRefFile(e.target.files?.[0] || null)}
                required
              />
            </div>
            <div style={{ display: 'flex', gap: '8px' }}>
              <button type="submit" className="btn btn-lime btn-sm" disabled={submittingRef}>
                {submittingRef ? 'Registering...' : 'Save to Trusted Registry'}
              </button>
              <button type="button" className="btn btn-secondary btn-sm" onClick={() => setShowAddRef(false)}>
                Cancel
              </button>
            </div>
          </form>
        )}

        {references.length === 0 ? (
          <div className="empty-state" style={{ padding: '22px' }}>
            <span>No custom trusted references registered yet. Register authentic official PDFs here to enable cryptographic &amp; semantic verification against ground truth.</span>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Title</th>
                  <th>Publisher</th>
                  <th>Official URL</th>
                  <th>Version</th>
                  <th>SHA-256</th>
                  <th style={{ textAlign: 'right' }}>Action</th>
                </tr>
              </thead>
              <tbody>
                {references.map((ref) => (
                  <tr key={ref._id}>
                    <td style={{ fontWeight: 600 }}>{ref.title}</td>
                    <td>{ref.publisher}</td>
                    <td style={{ maxWidth: '240px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      <a href={ref.officialSourceUrl} target="_blank" rel="noreferrer" style={{ color: 'var(--accent-cyan)' }}>
                        {ref.officialSourceUrl}
                      </a>
                    </td>
                    <td>{ref.version}</td>
                    <td className="mono" style={{ fontSize: '11px' }}>
                      {ref.sha256Fingerprint?.slice(0, 14)}...
                    </td>
                    <td style={{ textAlign: 'right' }}>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => handleDeleteRef(ref._id)}
                      >
                        <Trash2 size={12} />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      <EvidenceModal data={evidenceData} onClose={() => setEvidenceData(null)} />
    </div>
  );
}
