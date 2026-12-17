import { ExternalLink, FileWarning, Fingerprint, ShieldAlert, ShieldCheck, X } from 'lucide-react';
import { ClassificationBadge } from './ClassificationBadge';

export function EvidenceModal({ data, onClose }) {
  if (!data) return null;
  const { document, report } = data;

  const source = report?.sourceVerification || {};
  const fp = report?.fingerprintVerification || {};
  const sig = report?.signatureVerification || {};
  const ver = report?.versionComparison || {};
  const diffs = report?.contentDifferences || [];
  const anomalies = report?.anomalyDetection?.indicators || [];
  const missing = report?.missingEvidence || [];

  return (
    <div className="modal-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div className="modal-card" onClick={(e) => e.stopPropagation()}>
        <div className="modal-header">
          <div style={{ minWidth: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
              <h3 style={{ margin: 0, fontSize: '16px' }}>{document?.originalName}</h3>
              <ClassificationBadge classification={report?.classification || document?.classification} size="lg" />
            </div>
            <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginTop: '4px' }}>
              {document?.pageCount ?? '—'} page(s) • Verified{' '}
              {report?.verifiedAt ? new Date(report.verifiedAt).toLocaleString() : 'Not yet verified'}
            </div>
          </div>
          <button type="button" className="btn-icon" onClick={onClose} aria-label="Close evidence viewer">
            <X size={16} />
          </button>
        </div>

        <div className="modal-body" style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
          {/* Classification Explanation */}
          <div
            className={`alert ${
              report?.classification === 'verified'
                ? 'alert-success'
                : report?.classification === 'suspicious'
                  ? 'alert-danger'
                  : 'alert-warning'
            }`}
            style={{ marginBottom: 0 }}
          >
            {report?.classification === 'verified' ? (
              <ShieldCheck size={18} style={{ flexShrink: 0 }} />
            ) : (
              <ShieldAlert size={18} style={{ flexShrink: 0 }} />
            )}
            <div>
              <strong>Classification Reasoning:</strong> {report?.detailedReason || report?.shortExplanation}
            </div>
          </div>

          {/* Source & Fingerprint & Signature & Version Grid */}
          <div className="grid-2" style={{ gap: '12px' }}>
            <div className="card" style={{ padding: '14px' }}>
              <div style={{ fontWeight: 600, marginBottom: '8px', color: 'var(--accent-cyan)' }}>
                Official Source Verification
              </div>
              <div style={{ fontSize: '13px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div>
                  <span style={{ color: 'var(--text-secondary)' }}>Result: </span>
                  <strong>{source.status?.replace(/_/g, ' ') || 'Unavailable'}</strong>
                </div>
                <div>
                  <span style={{ color: 'var(--text-secondary)' }}>Claimed Publisher: </span>
                  <span>{source.claimedPublisher || 'Not specified'}</span>
                </div>
                {source.verifiedPublisher && (
                  <div>
                    <span style={{ color: 'var(--text-secondary)' }}>Verified Publisher: </span>
                    <span>{source.verifiedPublisher}</span>
                  </div>
                )}
                <div>
                  <span style={{ color: 'var(--text-secondary)' }}>Official Source URL: </span>
                  {source.officialSourceUrl ? (
                    <a
                      href={source.officialSourceUrl}
                      target="_blank"
                      rel="noreferrer"
                      style={{ color: 'var(--accent-cyan)', textDecoration: 'underline', wordBreak: 'break-all' }}
                    >
                      {source.officialSourceUrl} <ExternalLink size={12} style={{ display: 'inline' }} />
                    </a>
                  ) : (
                    <span>Unavailable</span>
                  )}
                </div>
                {source.limitation && (
                  <div style={{ color: 'var(--status-unverified)', fontSize: '12px' }}>
                    Limitation: {source.limitation}
                  </div>
                )}
              </div>
            </div>

            <div className="card" style={{ padding: '14px' }}>
              <div style={{ fontWeight: 600, marginBottom: '8px', color: 'var(--accent-cyan)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Fingerprint size={15} />
                Cryptographic & Signature Proof
              </div>
              <div style={{ fontSize: '12px', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div>
                  <span style={{ color: 'var(--text-secondary)' }}>Fingerprint Comparison: </span>
                  <strong style={{ textTransform: 'capitalize' }}>{fp.status || 'unavailable'}</strong>
                </div>
                <div>
                  <span style={{ color: 'var(--text-secondary)' }}>Uploaded SHA-256: </span>
                  <div className="mono" style={{ wordBreak: 'break-all', color: 'var(--text-primary)' }}>
                    {fp.uploadedSha256 || document?.sha256Fingerprint}
                  </div>
                </div>
                <div>
                  <span style={{ color: 'var(--text-secondary)' }}>Reference SHA-256: </span>
                  <div className="mono" style={{ wordBreak: 'break-all', color: 'var(--text-secondary)' }}>
                    {fp.referenceSha256 || 'No authenticated reference fingerprint available'}
                  </div>
                </div>
                <div>
                  <span style={{ color: 'var(--text-secondary)' }}>Digital Signature: </span>
                  <strong>{sig.status?.replace(/_/g, ' ') || 'unavailable'}</strong>
                  {sig.reason && <div style={{ color: 'var(--text-secondary)' }}>{sig.reason}</div>}
                </div>
                <div>
                  <span style={{ color: 'var(--text-secondary)' }}>Version Comparison: </span>
                  <strong>{ver.status?.replace(/_/g, ' ') || 'unavailable'}</strong>
                  {ver.uploadedVersion || ver.referenceVersion ? (
                    <span>
                      {' '}
                      (Uploaded: {ver.uploadedVersion || 'N/A'} vs Ref: {ver.referenceVersion || 'N/A'})
                    </span>
                  ) : null}
                  {ver.explanation && <div style={{ color: 'var(--text-secondary)' }}>{ver.explanation}</div>}
                </div>
              </div>
            </div>
          </div>

          {/* Missing Evidence / Limitations */}
          {missing.length > 0 && (
            <div className="card" style={{ padding: '14px' }}>
              <div style={{ fontWeight: 600, marginBottom: '6px', color: 'var(--status-unverified)' }}>
                Missing Evidence & Verification Limitations
              </div>
              <ul style={{ margin: 0, paddingLeft: '18px', color: 'var(--text-secondary)', fontSize: '13px' }}>
                {missing.map((item, idx) => (
                  <li key={idx}>{item}</li>
                ))}
              </ul>
            </div>
          )}

          {/* Content Comparison Differences */}
          <div className="card" style={{ padding: '14px' }}>
            <div style={{ fontWeight: 600, marginBottom: '10px', display: 'flex', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
              <span>Detected Content Differences ({diffs.length})</span>
              {report?.affectedPageNumbers?.length > 0 && (
                <span className="badge badge-suspicious">
                  Affected Pages: {report.affectedPageNumbers.join(', ')}
                </span>
              )}
            </div>

            {diffs.length === 0 ? (
              <div style={{ color: 'var(--text-secondary)', fontSize: '13px' }}>
                {source.matchedReferenceId
                  ? 'No textual or semantic discrepancies detected against the authenticated reference.'
                  : 'Content comparison could not be performed because no authenticated reference was available.'}
              </div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '10px' }}>
                {diffs.map((diff, idx) => (
                  <div
                    key={idx}
                    style={{
                      padding: '12px',
                      borderRadius: '10px',
                      backgroundColor: '#07131f',
                      border: '1px solid rgba(239, 68, 68, 0.3)',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', gap: '8px', marginBottom: '8px', flexWrap: 'wrap' }}>
                      <span className="badge badge-suspicious">
                        {diff.category?.replace(/_/g, ' ')}
                      </span>
                      <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                        Page {diff.pageNumber ?? 'N/A'}
                      </span>
                    </div>
                    <div className="grid-2" style={{ gap: '10px', fontSize: '12px', marginBottom: '8px' }}>
                      <div style={{ padding: '8px', borderRadius: '8px', background: 'rgba(34, 197, 94, 0.08)', border: '1px solid rgba(34, 197, 94, 0.25)' }}>
                        <div style={{ fontWeight: 600, color: 'var(--status-verified)', marginBottom: '4px' }}>
                          Original Reference Passage
                        </div>
                        <div>{diff.originalPassage}</div>
                      </div>
                      <div style={{ padding: '8px', borderRadius: '8px', background: 'rgba(239, 68, 68, 0.08)', border: '1px solid rgba(239, 68, 68, 0.25)' }}>
                        <div style={{ fontWeight: 600, color: 'var(--status-suspicious)', marginBottom: '4px' }}>
                          Uploaded Document Passage
                        </div>
                        <div>{diff.uploadedPassage}</div>
                      </div>
                    </div>
                    <div style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                      <strong>Analysis:</strong> {diff.explanation}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Anomaly Indicators (Risk Signal Only) */}
          {anomalies.length > 0 && (
            <div className="card" style={{ padding: '14px' }}>
              <div style={{ fontWeight: 600, marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px', color: 'var(--status-unverified)' }}>
                <FileWarning size={15} />
                Content Anomaly Risk Indicators ({anomalies.length})
              </div>
              <div style={{ fontSize: '12px', color: 'var(--text-secondary)', marginBottom: '8px' }}>
                Note: Suspected AI-generated phrasing or stylistic anomalies are risk indicators only, never conclusive proof of tampering.
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                {anomalies.map((ind, idx) => (
                  <div key={idx} style={{ padding: '8px 10px', borderRadius: '8px', background: '#07131f', border: '1px solid var(--border-subtle)', fontSize: '12px' }}>
                    <div style={{ fontWeight: 600 }}>
                      {ind.type.replace(/_/g, ' ')} • Page {ind.pageNumber ?? 'N/A'} ({ind.severity})
                    </div>
                    <div style={{ color: 'var(--text-secondary)' }}>{ind.explanation}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
