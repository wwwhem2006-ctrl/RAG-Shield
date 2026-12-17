import { useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import {
  AlertTriangle,
  CheckCircle2,
  FilePlus2,
  FileText,
  Globe,
  Loader2,
  RefreshCw,
  ShieldCheck,
  Trash2,
  UploadCloud,
} from 'lucide-react';
import { api } from '../services/api';

const MAX_BYTES = 25 * 1024 * 1024;

const formatBytes = (bytes) => {
  if (!bytes) return '0 B';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
};

export function DocumentUpload({ addToast }) {
  const navigate = useNavigate();
  const [queue, setQueue] = useState([]);
  const [dragActive, setDragActive] = useState(false);
  const [allowExternalSearch, setAllowExternalSearch] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [replaceIndex, setReplaceIndex] = useState(null);

  const fileInputRef = useRef(null);
  const replaceInputRef = useRef(null);

  const validateClientFile = async (file) => {
    const ext = file.name.split('.').pop()?.toLowerCase();
    if (ext !== 'pdf' && ext !== 'txt') {
      return { valid: false, error: 'Unsupported format. Please upload .pdf or .txt files.' };
    }
    if (file.size === 0) {
      return { valid: false, error: 'File is empty (0 bytes).' };
    }
    if (file.size > MAX_BYTES) {
      return { valid: false, error: 'Exceeds 25 MB limit.' };
    }
    if (ext === 'pdf') {
      const header = await file.slice(0, 16).text();
      if (!header.includes('%PDF-')) {
        return { valid: false, error: 'Invalid or corrupted PDF header (%PDF- missing).' };
      }
    }
    return { valid: true, error: null };
  };

  const addFilesToQueue = async (fileList) => {
    const incoming = Array.from(fileList || []);
    if (incoming.length === 0) return;

    const additions = [];
    for (const file of incoming) {
      const duplicateInQueue = queue.some(
        (item) => item.file.name === file.name && item.file.size === file.size
      );
      if (duplicateInQueue) {
        addToast(`Duplicate file "${file.name}" skipped from upload queue.`, 'error');
        continue;
      }

      const check = await validateClientFile(file);
      additions.push({
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
        file,
        status: check.valid ? 'ready' : 'invalid',
        progress: 0,
        error: check.error,
        uploadedDoc: null,
      });
    }

    if (additions.length > 0) {
      setQueue((prev) => [...prev, ...additions]);
    }
  };

  const handleReplaceAt = async (file) => {
    if (replaceIndex === null || !file) return;
    const check = await validateClientFile(file);
    setQueue((prev) =>
      prev.map((item, idx) =>
        idx === replaceIndex
          ? {
              ...item,
              file,
              status: check.valid ? 'ready' : 'invalid',
              progress: 0,
              error: check.error,
              uploadedDoc: null,
            }
          : item
      )
    );
    setReplaceIndex(null);
  };

  const removeItem = (id) => {
    setQueue((prev) => prev.filter((item) => item.id !== id));
  };

  const handleVerifyDocuments = async () => {
    const validItems = queue.filter((item) => item.status === 'ready' || item.status === 'error');
    if (validItems.length === 0) {
      addToast('Add at least one valid PDF document to upload and verify.', 'error');
      return;
    }

    setProcessing(true);
    const verifiedIds = [];

    for (const item of validItems) {
      setQueue((prev) =>
        prev.map((q) =>
          q.id === item.id ? { ...q, status: 'uploading', progress: 10, error: null } : q
        )
      );

      try {
        const uploadRes = await api.uploadDocuments(
          [item.file],
          { autoVerify: false, allowExternalSearch },
          (evt) => {
            if (evt.total) {
              const pct = Math.min(55, Math.round((evt.loaded / evt.total) * 55));
              setQueue((prev) =>
                prev.map((q) => (q.id === item.id ? { ...q, progress: pct } : q))
              );
            }
          }
        );

        if (uploadRes.duplicates?.length > 0 && uploadRes.documents?.length === 0) {
          const dup = uploadRes.duplicates[0];
          setQueue((prev) =>
            prev.map((q) =>
              q.id === item.id
                ? {
                    ...q,
                    status: 'duplicate',
                    progress: 100,
                    error: dup.message,
                    uploadedDoc: dup.existingDocument,
                  }
                : q
            )
          );
          if (dup.existingDocument?._id) {
            verifiedIds.push(dup.existingDocument._id);
          }
          continue;
        }

        const createdDoc = uploadRes.documents?.[0];
        if (!createdDoc) {
          const errMsg = uploadRes.errors?.[0]?.error || 'Upload failed.';
          throw new Error(errMsg);
        }

        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id ? { ...q, status: 'verifying', progress: 72, uploadedDoc: createdDoc } : q
          )
        );

        const verifyRes = await api.verifyDocuments([createdDoc._id], allowExternalSearch);
        const resultItem = verifyRes.results?.[0];

        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id
              ? {
                  ...q,
                  status: 'verified_done',
                  progress: 100,
                  uploadedDoc: resultItem?.document || createdDoc,
                }
              : q
          )
        );
        verifiedIds.push(createdDoc._id);
      } catch (err) {
        setQueue((prev) =>
          prev.map((q) =>
            q.id === item.id ? { ...q, status: 'error', progress: 0, error: err.message } : q
          )
        );
      }
    }

    setProcessing(false);
    if (verifiedIds.length > 0) {
      addToast(`Completed analysis & verification for ${verifiedIds.length} document(s).`, 'success');
      navigate('/verification');
    }
  };

  return (
    <div>
      <div className="card" style={{ marginBottom: '20px' }}>
        <div
          style={{
            border: `2px dashed ${dragActive ? 'var(--accent-cyan)' : 'var(--border-strong)'}`,
            borderRadius: '12px',
            padding: '34px 20px',
            textAlign: 'center',
            backgroundColor: dragActive ? 'rgba(0, 212, 255, 0.08)' : '#07131f',
            transition: 'all 0.16s ease',
          }}
          onDragOver={(e) => {
            e.preventDefault();
            setDragActive(true);
          }}
          onDragLeave={() => setDragActive(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDragActive(false);
            addFilesToQueue(e.dataTransfer.files);
          }}
        >
          <UploadCloud size={40} style={{ color: 'var(--accent-cyan)', marginBottom: '10px' }} />
          <h2 style={{ margin: '0 0 8px', fontSize: '18px' }}>
            Upload Multiple PDF Documents for Verification
          </h2>
          <p style={{ margin: '0 auto 18px', maxWidth: '600px', color: 'var(--text-secondary)', fontSize: '13px' }}>
            Drag and drop multiple <strong>.pdf</strong> (or <strong>.txt</strong>) files up to 25 MB each. RAG Shield extracts page-level text, computes SHA-256 fingerprints, discovers authoritative sources, and detects poisoning before chat.
          </p>

          <input
            ref={fileInputRef}
            type="file"
            multiple
            accept=".pdf,.txt,application/pdf,text/plain"
            style={{ display: 'none' }}
            onChange={(e) => {
              addFilesToQueue(e.target.files);
              e.target.value = '';
            }}
          />
          <input
            ref={replaceInputRef}
            type="file"
            accept=".pdf,.txt,application/pdf,text/plain"
            style={{ display: 'none' }}
            onChange={(e) => {
              handleReplaceAt(e.target.files?.[0]);
              e.target.value = '';
            }}
          />

          <button
            type="button"
            className="btn btn-primary"
            disabled={processing}
            onClick={() => fileInputRef.current?.click()}
          >
            <FilePlus2 size={16} />
            Select PDFs
          </button>
        </div>

        {/* External Source Discovery Privacy Toggle */}
        <div
          style={{
            marginTop: '16px',
            padding: '12px 14px',
            borderRadius: '10px',
            backgroundColor: '#07131f',
            border: '1px solid var(--border-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <Globe size={18} style={{ color: 'var(--accent-cyan)' }} />
            <div>
              <div style={{ fontWeight: 600, fontSize: '13px' }}>
                Authorize External Official Source Discovery
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                Searches configured official web portals using only document title &amp; claimed publisher (never confidential document body text).
              </div>
            </div>
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: '8px', cursor: 'pointer', fontSize: '13px', fontWeight: 600 }}>
            <input
              type="checkbox"
              checked={allowExternalSearch}
              onChange={(e) => setAllowExternalSearch(e.target.checked)}
              disabled={processing}
            />
            Allow Search
          </label>
        </div>
      </div>

      {/* Upload Queue */}
      <div className="card">
        <div className="card-header">
          <h3 className="card-title">
            <FileText size={17} style={{ color: 'var(--accent-cyan)' }} />
            Upload Queue ({queue.length})
          </h3>
          <button
            type="button"
            className="btn btn-lime"
            disabled={processing || queue.filter((q) => q.status === 'ready' || q.status === 'error').length === 0}
            onClick={handleVerifyDocuments}
          >
            {processing ? (
              <>
                <Loader2 size={16} className="spin" />
                Analyzing &amp; Verifying...
              </>
            ) : (
              <>
                <ShieldCheck size={16} />
                Verify Documents
              </>
            )}
          </button>
        </div>

        {queue.length === 0 ? (
          <div className="empty-state" style={{ padding: '28px' }}>
            <FileText size={28} style={{ color: 'var(--text-muted)' }} />
            <span>No files queued yet. Select or drag-and-drop PDF files above.</span>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
            {queue.map((item, idx) => (
              <div
                key={item.id}
                style={{
                  padding: '12px 14px',
                  borderRadius: '10px',
                  backgroundColor: '#07131f',
                  border: `1px solid ${
                    item.status === 'invalid' || item.status === 'error'
                      ? 'rgba(239, 68, 68, 0.4)'
                      : 'var(--border-subtle)'
                  }`,
                }}
              >
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: '12px',
                    flexWrap: 'wrap',
                  }}
                >
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 600 }}>{item.file.name}</div>
                    <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                      {formatBytes(item.file.size)}
                      {item.uploadedDoc?.pageCount ? ` • ${item.uploadedDoc.pageCount} page(s)` : ''}
                      {item.uploadedDoc?.isScanned ? ' • Scanned PDF detected' : ''}
                    </div>
                  </div>

                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    {item.status === 'ready' && <span className="badge badge-cyan">Ready</span>}
                    {(item.status === 'uploading' || item.status === 'verifying') && (
                      <span className="badge badge-blue">
                        <Loader2 size={12} className="spin" />
                        {item.status === 'uploading' ? `Uploading ${item.progress}%` : 'Verifying...'}
                      </span>
                    )}
                    {item.status === 'verified_done' && (
                      <span className="badge badge-verified">
                        <CheckCircle2 size={12} />
                        Analyzed
                      </span>
                    )}
                    {(item.status === 'invalid' || item.status === 'error' || item.status === 'duplicate') && (
                      <span className="badge badge-warning">
                        <AlertTriangle size={12} />
                        {item.status === 'duplicate' ? 'Duplicate' : 'Issue'}
                      </span>
                    )}

                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={processing}
                      onClick={() => {
                        setReplaceIndex(idx);
                        replaceInputRef.current?.click();
                      }}
                    >
                      <RefreshCw size={12} />
                      Replace
                    </button>
                    <button
                      type="button"
                      className="btn btn-danger btn-sm"
                      disabled={processing}
                      onClick={() => removeItem(item.id)}
                    >
                      <Trash2 size={12} />
                      Remove
                    </button>
                  </div>
                </div>

                {(item.status === 'uploading' || item.status === 'verifying') && (
                  <div
                    style={{
                      height: '5px',
                      backgroundColor: '#101e2d',
                      borderRadius: '999px',
                      overflow: 'hidden',
                      marginTop: '10px',
                    }}
                  >
                    <div
                      style={{
                        width: `${item.progress}%`,
                        height: '100%',
                        background: 'linear-gradient(90deg, #007bff, #00d4ff, #a3ff12)',
                        transition: 'width 0.2s ease',
                      }}
                    />
                  </div>
                )}

                {item.error && (
                  <div style={{ marginTop: '8px', fontSize: '12px', color: 'var(--status-unverified)' }}>
                    {item.error}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
