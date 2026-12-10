import { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Eye,
  FileText,
  Loader2,
  RefreshCw,
  Trash2,
  UploadCloud,
  X,
} from 'lucide-react';
import { api } from '../services/api';

const MAX_BYTES = 10 * 1024 * 1024;

const formatBytes = (bytes) => {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

const STATUS_BADGE = {
  indexed: 'badge-success',
  processing: 'badge-warning',
  failed: 'badge-danger',
};

export function KnowledgeBase({ addToast }) {
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [error, setError] = useState(null);
  const [previewDoc, setPreviewDoc] = useState(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [dragActive, setDragActive] = useState(false);

  const fileInputRef = useRef(null);

  const loadDocuments = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await api.listDocuments();
      setDocuments(res.documents || []);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  const handleFileUpload = async (file) => {
    if (!file) return;
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext !== 'pdf' && ext !== 'txt') {
      addToast('Only .pdf and .txt files are supported.', 'error');
      return;
    }
    if (file.size > MAX_BYTES) {
      addToast('File exceeds the 10 MB upload limit.', 'error');
      return;
    }

    setUploading(true);
    setUploadProgress(0);
    setError(null);
    try {
      const res = await api.uploadDocument(file, (event) => {
        if (event.total) {
          setUploadProgress(Math.round((event.loaded / event.total) * 100));
        }
      });
      addToast(res.message || 'Document indexed successfully.', 'success');
      await loadDocuments();
    } catch (err) {
      setError(err.message);
      addToast(err.message, 'error');
      await loadDocuments();
    } finally {
      setUploading(false);
      setUploadProgress(0);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handlePreview = async (id) => {
    setLoadingPreview(true);
    try {
      const res = await api.getDocument(id);
      setPreviewDoc(res.document);
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setLoadingPreview(false);
    }
  };

  const handleDelete = async (doc) => {
    try {
      const res = await api.deleteDocument(doc._id);
      setDocuments((prev) => prev.filter((d) => d._id !== doc._id));
      if (previewDoc?._id === doc._id) setPreviewDoc(null);
      addToast(res.message || 'Document deleted.', 'success');
    } catch (err) {
      addToast(err.message, 'error');
    }
  };

  return (
    <div>
      {error && (
        <div className="alert alert-danger">
          <AlertTriangle size={18} style={{ flexShrink: 0 }} />
          <span>{error}</span>
        </div>
      )}

      {/* Upload Dropzone */}
      <div
        className="card"
        style={{
          marginBottom: '20px',
          borderStyle: 'dashed',
          borderColor: dragActive ? 'var(--accent-blue)' : 'var(--border-strong)',
          backgroundColor: dragActive
            ? 'var(--accent-blue-soft)'
            : 'var(--bg-surface)',
        }}
        onDragOver={(e) => {
          e.preventDefault();
          setDragActive(true);
        }}
        onDragLeave={() => setDragActive(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDragActive(false);
          const dropped = e.dataTransfer.files?.[0];
          if (dropped) handleFileUpload(dropped);
        }}
      >
        <div className="empty-state" style={{ padding: '26px 16px' }}>
          <UploadCloud size={34} style={{ color: 'var(--accent-blue)' }} />
          <div style={{ fontWeight: 600, fontSize: '15px', color: 'var(--text-primary)' }}>
            Upload Documents to Knowledge Base
          </div>
          <div style={{ maxWidth: '520px', fontSize: '13px' }}>
            Supported formats: <strong>.pdf</strong> and <strong>.txt</strong> (max
            10 MB). Documents are extracted, chunked, embedded via Gemini, and
            stored in MongoDB Atlas Vector Search.
          </div>

          <input
            ref={fileInputRef}
            type="file"
            accept=".pdf,.txt,application/pdf,text/plain"
            style={{ display: 'none' }}
            onChange={(e) => handleFileUpload(e.target.files?.[0])}
          />

          <button
            type="button"
            className="btn btn-primary"
            disabled={uploading}
            onClick={() => fileInputRef.current?.click()}
          >
            {uploading ? (
              <>
                <Loader2 size={16} className="spin" />
                Indexing ({uploadProgress}%)...
              </>
            ) : (
              <>
                <UploadCloud size={16} />
                Choose File
              </>
            )}
          </button>
        </div>
      </div>

      {/* Document List */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            <FileText size={17} style={{ color: 'var(--accent-purple)' }} />
            Indexed Documents ({documents.length})
          </h3>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            onClick={loadDocuments}
            disabled={loading}
          >
            <RefreshCw size={14} className={loading ? 'spin' : ''} />
            Refresh
          </button>
        </div>

        {loading && documents.length === 0 ? (
          <div className="empty-state">
            <Loader2 size={24} className="spin" />
            <span>Loading knowledge base...</span>
          </div>
        ) : documents.length === 0 ? (
          <div className="empty-state">
            <FileText size={28} />
            <span>
              No documents uploaded yet. Upload a PDF or TXT file (such as{' '}
              <code>sample-data/sample-policy.txt</code>) to get started.
            </span>
          </div>
        ) : (
          <div className="table-wrap">
            <table className="table">
              <thead>
                <tr>
                  <th>Document</th>
                  <th>Type</th>
                  <th>Size</th>
                  <th>Pages</th>
                  <th>Chunks</th>
                  <th>Status</th>
                  <th>Uploaded</th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {documents.map((doc) => (
                  <tr key={doc._id}>
                    <td>
                      <div style={{ fontWeight: 600 }}>{doc.originalName}</div>
                      {doc.errorMessage && (
                        <div style={{ fontSize: '12px', color: 'var(--status-danger)' }}>
                          {doc.errorMessage}
                        </div>
                      )}
                    </td>
                    <td>
                      <span className="badge badge-neutral">
                        {doc.fileType?.toUpperCase()}
                      </span>
                    </td>
                    <td>{formatBytes(doc.fileSize)}</td>
                    <td>{doc.pageCount ?? '—'}</td>
                    <td>{doc.chunkCount ?? 0}</td>
                    <td>
                      <span
                        className={`badge ${
                          STATUS_BADGE[doc.status] || 'badge-neutral'
                        }`}
                      >
                        {doc.status}
                      </span>
                    </td>
                    <td style={{ color: 'var(--text-secondary)' }}>
                      {new Date(doc.createdAt).toLocaleString()}
                    </td>
                    <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        style={{ marginRight: '6px' }}
                        onClick={() => handlePreview(doc._id)}
                        disabled={loadingPreview}
                      >
                        <Eye size={13} />
                        Preview
                      </button>
                      <button
                        type="button"
                        className="btn btn-danger btn-sm"
                        onClick={() => handleDelete(doc)}
                      >
                        <Trash2 size={13} />
                        Delete
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Document Preview Modal */}
      {previewDoc && (
        <div
          className="modal-backdrop"
          onClick={() => setPreviewDoc(null)}
          role="dialog"
          aria-modal="true"
        >
          <div className="modal-card" onClick={(e) => e.stopPropagation()}>
            <div className="modal-header">
              <div>
                <h3 style={{ margin: 0, fontSize: '16px' }}>
                  {previewDoc.originalName}
                </h3>
                <div style={{ fontSize: '12px', color: 'var(--text-muted)' }}>
                  {previewDoc.chunkCount} chunks • {previewDoc.embeddingModel} (
                  {previewDoc.embeddingDimension}d)
                </div>
              </div>
              <button
                type="button"
                className="btn-icon"
                onClick={() => setPreviewDoc(null)}
                aria-label="Close preview"
              >
                <X size={16} />
              </button>
            </div>
            <div className="modal-body">
              <pre
                style={{
                  whiteSpace: 'pre-wrap',
                  wordBreak: 'break-word',
                  margin: 0,
                  fontSize: '13px',
                  lineHeight: 1.6,
                  color: 'var(--text-secondary)',
                }}
              >
                {previewDoc.extractedText || previewDoc.previewText || 'No text preview available.'}
              </pre>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
