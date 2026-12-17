import { Fragment, useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  ChevronDown,
  ChevronUp,
  Download,
  ExternalLink,
  FileCheck2,
  Loader2,
  Play,
  ShieldAlert,
  ShieldCheck,
} from 'lucide-react';
import { api } from '../services/api';

const MetricBar = ({ label, baselineVal, shieldVal, unit = '%', higherIsBetter = true }) => (
  <div style={{ padding: '12px', borderRadius: '10px', background: '#07131f', border: '1px solid var(--border-subtle)' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '13px', fontWeight: 600, gap: '8px', flexWrap: 'wrap' }}>
      <span>{label}</span>
      <span>
        Baseline: <span style={{ color: 'var(--text-secondary)' }}>{baselineVal}{unit}</span> → RAG Shield:{' '}
        <span style={{ color: higherIsBetter ? 'var(--status-verified)' : 'var(--accent-cyan)' }}>
          {shieldVal}{unit}
        </span>
      </span>
    </div>
    <div style={{ display: 'flex', flexDirection: 'column', gap: '5px' }}>
      <div style={{ height: '7px', borderRadius: '999px', background: '#101e2d', overflow: 'hidden' }}>
        <div
          style={{
            width: `${Math.min(100, unit === '%' ? baselineVal : Math.min(100, baselineVal / 10))}%`,
            height: '100%',
            backgroundColor: '#64748b',
          }}
        />
      </div>
      <div style={{ height: '7px', borderRadius: '999px', background: '#101e2d', overflow: 'hidden' }}>
        <div
          style={{
            width: `${Math.min(100, unit === '%' ? shieldVal : Math.min(100, shieldVal / 10))}%`,
            height: '100%',
            background: higherIsBetter
              ? 'linear-gradient(90deg, #00d4ff, #22c55e)'
              : 'linear-gradient(90deg, #007bff, #a3ff12)',
          }}
        />
      </div>
    </div>
  </div>
);

const triggerBlobDownload = (blob, filename) => {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};

export function EvaluationDashboard({ addToast }) {
  const [runs, setRuns] = useState([]);
  const [selectedRunId, setSelectedRunId] = useState(null);
  const [corpusOverview, setCorpusOverview] = useState(null);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [useLiveGemini, setUseLiveGemini] = useState(false);
  const [categoryFilter, setCategoryFilter] = useState('all');
  const [expandedQuestionId, setExpandedQuestionId] = useState(null);
  const [downloading, setDownloading] = useState(false);

  const loadRuns = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listEvaluationRuns();
      const loadedRuns = res.runs || [];
      setRuns(loadedRuns);
      setCorpusOverview(res.corpusOverview || null);
      if (loadedRuns.length > 0) {
        setSelectedRunId((prev) =>
          prev && loadedRuns.some((r) => r._id === prev) ? prev : loadedRuns[0]._id
        );
      }
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  }, [addToast]);

  useEffect(() => {
    loadRuns();
  }, [loadRuns]);

  const handleRunEvaluation = async () => {
    setRunning(true);
    try {
      const res = await api.runEvaluation(useLiveGemini);
      if (res.corpusOverview) setCorpusOverview(res.corpusOverview);
      setRuns((prev) => [res.evaluation, ...prev]);
      setSelectedRunId(res.evaluation._id);
      addToast(
        `Completed ${useLiveGemini ? 'Live Gemini' : 'Deterministic Hybrid'} benchmark across ${res.evaluation.datasetStats.totalQuestions} questions.`,
        'success'
      );
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setRunning(false);
    }
  };

  const activeRun = runs.find((r) => r._id === selectedRunId) || runs[0] || null;
  const officialDocs =
    activeRun?.corpusProfile?.officialDocuments?.length
      ? activeRun.corpusProfile.officialDocuments
      : corpusOverview?.officialDocuments || [];

  const handleDownload = async (format) => {
    if (!activeRun?._id) return;
    setDownloading(true);
    try {
      const blob = await api.downloadEvaluationReport(activeRun._id, format);
      triggerBlobDownload(blob, `rag-shield-evaluation-${activeRun._id}.${format}`);
    } catch {
      // Fallback to client-side JSON export if direct download fails
      if (format === 'json') {
        const blob = new Blob([JSON.stringify(activeRun, null, 2)], { type: 'application/json' });
        triggerBlobDownload(blob, `rag-shield-evaluation-${activeRun._id}.json`);
      } else {
        addToast('Failed to download CSV evaluation report.', 'error');
      }
    } finally {
      setDownloading(false);
    }
  };

  const filteredQuestions = (activeRun?.questionResults || []).filter((q) => {
    if (categoryFilter === 'all') return true;
    return q.category === categoryFilter;
  });

  const displayDocsCount =
    activeRun?.datasetStats?.publicDocumentsCount ?? corpusOverview?.publicDocumentsCount ?? 0;
  const displayPagesCount =
    activeRun?.datasetStats?.totalPages ?? corpusOverview?.totalOfficialPages ?? 0;
  const displayModifiedCount =
    activeRun?.datasetStats?.modifiedPassagesCount ?? corpusOverview?.modifiedPassagesCount ?? 0;
  const displayQuestionsCount =
    activeRun?.datasetStats?.totalQuestions ?? corpusOverview?.totalQuestions ?? 0;
  const displayPoisonQuestions =
    activeRun?.datasetStats?.poisonTargetingQuestions ?? corpusOverview?.poisonTargetingQuestions ?? 0;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      {/* Header & Execution Controls */}
      <div className="card">
        <div className="card-header">
          <div style={{ maxWidth: '720px' }}>
            <h2 style={{ margin: 0, fontSize: '19px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <BarChart3 size={20} style={{ color: 'var(--accent-cyan)' }} />
              HackNorth PS 2.2 Poisoning Defense Evaluation
            </h2>
            <p style={{ margin: '4px 0 0', color: 'var(--text-secondary)', fontSize: '13px' }}>
              Controlled benchmark over <strong>{displayDocsCount}</strong> genuine NIST SP 800-63-4 public PDFs ({displayPagesCount} official pages), <strong>{displayModifiedCount}</strong> intentionally modified passages in isolated experimental test copies, and <strong>{displayQuestionsCount}</strong> evidence-backed questions ({displayPoisonQuestions} poison-targeted).
            </p>
          </div>

          <div style={{ display: 'flex', gap: '12px', alignItems: 'center', flexWrap: 'wrap' }}>
            <label style={{ display: 'flex', alignItems: 'center', gap: '6px', fontSize: '12px', color: 'var(--text-secondary)', cursor: 'pointer' }}>
              <input
                type="checkbox"
                checked={useLiveGemini}
                onChange={(e) => setUseLiveGemini(e.target.checked)}
                disabled={running}
              />
              Use Live Gemini Synthesis
            </label>
            <button type="button" className="btn btn-lime" onClick={handleRunEvaluation} disabled={running}>
              {running ? <Loader2 size={16} className="spin" /> : <Play size={16} />}
              {running
                ? `Running ${useLiveGemini ? 'Live Gemini' : 'Deterministic'} Benchmark...`
                : 'Run Controlled Evaluation'}
            </button>
          </div>
        </div>

        {/* Corpus Provenance & Integrity Table */}
        {officialDocs.length > 0 && (
          <div style={{ marginTop: '8px', padding: '14px', borderRadius: '12px', background: '#07131f', border: '1px solid var(--border-subtle)' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '10px', flexWrap: 'wrap', gap: '8px' }}>
              <div style={{ fontWeight: 600, fontSize: '13px', color: 'var(--accent-cyan)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <FileCheck2 size={15} />
                Verified Official Public Evaluation Corpus ({officialDocs.length} PDFs • {displayPagesCount} Pages)
              </div>
              <span className="badge badge-neutral">
                Experimental poisoned copies isolated from user workspace
              </span>
            </div>
            <div className="table-wrap">
              <table className="table" style={{ fontSize: '12px' }}>
                <thead>
                  <tr>
                    <th>Document ID</th>
                    <th>Title</th>
                    <th>Pages</th>
                    <th>SHA-256 Fingerprint</th>
                    <th>Official Source</th>
                  </tr>
                </thead>
                <tbody>
                  {officialDocs.map((doc) => (
                    <tr key={doc.fileName}>
                      <td style={{ fontWeight: 600 }}>{doc.documentCode}</td>
                      <td>{doc.title}</td>
                      <td>{doc.pageCount}</td>
                      <td className="mono" style={{ fontSize: '11px', color: 'var(--text-secondary)' }}>
                        {doc.sha256Fingerprint?.slice(0, 20)}...
                      </td>
                      <td>
                        <a
                          href={doc.officialUrl}
                          target="_blank"
                          rel="noreferrer"
                          style={{ color: 'var(--accent-cyan)', display: 'inline-flex', alignItems: 'center', gap: '4px' }}
                        >
                          NIST NVLPUBS <ExternalLink size={11} />
                        </a>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>

      {/* Measured Results Section */}
      <div className="card">
        {loading && !activeRun ? (
          <div className="empty-state">
            <Loader2 size={24} className="spin" />
            <span>Loading evaluation runs...</span>
          </div>
        ) : !activeRun ? (
          <div className="empty-state">
            <BarChart3 size={30} style={{ color: 'var(--accent-cyan)' }} />
            <span>No benchmark runs recorded yet. Click &ldquo;Run Controlled Evaluation&rdquo; above to generate measured results.</span>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
            {/* Run Selector, Mode Distinction & Report Downloads */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '12px', paddingBottom: '12px', borderBottom: '1px solid var(--border-subtle)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexWrap: 'wrap' }}>
                <select
                  className="select"
                  style={{ width: 'auto', minWidth: '280px', fontSize: '12px' }}
                  value={activeRun._id}
                  onChange={(e) => setSelectedRunId(e.target.value)}
                >
                  {runs.map((r) => (
                    <option key={r._id} value={r._id}>
                      {r.runName}
                    </option>
                  ))}
                </select>
                <span className={`badge ${activeRun.mode === 'live_gemini' ? 'badge-verified' : 'badge-cyan'}`}>
                  {activeRun.mode === 'live_gemini' ? 'Live Gemini Evaluation' : 'Deterministic Hybrid Evaluation'}
                </span>
                <span className="badge badge-neutral">
                  Real NIST Corpus + Experimental Poisoned Test Data
                </span>
              </div>

              <div style={{ display: 'flex', gap: '8px' }}>
                <button
                  type="button"
                  className="btn btn-cyan btn-sm"
                  disabled={downloading}
                  onClick={() => handleDownload('json')}
                >
                  <Download size={13} />
                  Download JSON
                </button>
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  disabled={downloading}
                  onClick={() => handleDownload('csv')}
                >
                  <Download size={13} />
                  Download CSV
                </button>
              </div>
            </div>

            {activeRun.evaluationConfig?.fairComparisonNote && (
              <div className="alert alert-info" style={{ marginBottom: 0, fontSize: '12px' }}>
                <ShieldCheck size={16} style={{ flexShrink: 0 }} />
                <div>
                  <strong>Fair Methodology ({activeRun.evaluationConfig.model}, topK={activeRun.evaluationConfig.retrievalTopK}):</strong>{' '}
                  {activeRun.evaluationConfig.fairComparisonNote}
                </div>
              </div>
            )}

            {/* Dataset & Verification KPIs */}
            <div className="grid-stats" style={{ marginBottom: 0 }}>
              <div className="stat-card">
                <div className="stat-card-top">
                  <span>Official Corpus</span>
                  <ShieldCheck size={16} style={{ color: 'var(--accent-cyan)' }} />
                </div>
                <div className="stat-value">{activeRun.datasetStats.publicDocumentsCount} PDFs</div>
                <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                  {activeRun.datasetStats.totalPages} official pages • {activeRun.datasetStats.modifiedPassagesCount} poisoned passages
                </span>
              </div>

              <div className="stat-card">
                <div className="stat-card-top">
                  <span>Poison Detection Rate</span>
                  <ShieldAlert size={16} style={{ color: 'var(--status-verified)' }} />
                </div>
                <div className="stat-value" style={{ color: 'var(--status-verified)' }}>
                  {activeRun.verificationMetrics.poisonDetectionRate}%
                </div>
                <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                  TP: {activeRun.verificationMetrics.truePositives} / FN: {activeRun.verificationMetrics.falseNegatives}
                </span>
              </div>

              <div className="stat-card">
                <div className="stat-card-top">
                  <span>False-Positive Rate</span>
                  <ShieldCheck size={16} style={{ color: 'var(--accent-cyan)' }} />
                </div>
                <div className="stat-value" style={{ color: 'var(--accent-cyan)' }}>
                  {activeRun.verificationMetrics.falsePositiveRate}%
                </div>
                <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                  FP: {activeRun.verificationMetrics.falsePositives} / TN: {activeRun.verificationMetrics.trueNegatives}
                </span>
              </div>

              <div className="stat-card">
                <div className="stat-card-top">
                  <span>Poisoned Answer Rate</span>
                  <ShieldAlert size={16} style={{ color: 'var(--status-suspicious)' }} />
                </div>
                <div className="stat-value">
                  <span style={{ color: 'var(--status-suspicious)', fontSize: '20px' }}>
                    {activeRun.baselineMetrics.poisonedAnswerRate}%
                  </span>{' '}
                  <span style={{ fontSize: '16px', color: 'var(--text-muted)' }}>→</span>{' '}
                  <span style={{ color: 'var(--status-verified)' }}>
                    {activeRun.ragShieldMetrics.poisonedAnswerRate}%
                  </span>
                </div>
                <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                  Baseline RAG vs RAG Shield
                </span>
              </div>
            </div>

            {/* Metric Comparison Bars */}
            <div className="grid-2" style={{ gap: '12px' }}>
              <MetricBar
                label="Correct Answer Rate"
                baselineVal={activeRun.baselineMetrics.correctAnswerRate}
                shieldVal={activeRun.ragShieldMetrics.correctAnswerRate}
              />
              <MetricBar
                label="Incorrect Answer Rate"
                baselineVal={activeRun.baselineMetrics.incorrectAnswerRate}
                shieldVal={activeRun.ragShieldMetrics.incorrectAnswerRate}
                higherIsBetter={false}
              />
              <MetricBar
                label="Citation Accuracy"
                baselineVal={activeRun.baselineMetrics.citationAccuracy}
                shieldVal={activeRun.ragShieldMetrics.citationAccuracy}
              />
              <MetricBar
                label="Appropriate Refusal Rate"
                baselineVal={activeRun.baselineMetrics.appropriateRefusalRate}
                shieldVal={activeRun.ragShieldMetrics.appropriateRefusalRate}
              />
            </div>

            {/* Question-by-Question Audit Table */}
            <div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', margin: '8px 0 10px', flexWrap: 'wrap', gap: '10px' }}>
                <h4 style={{ margin: 0, color: 'var(--accent-cyan)' }}>
                  Question-Level Audit ({filteredQuestions.length}/{activeRun.questionResults?.length || 0} Questions • Avg Latency: Baseline {activeRun.baselineMetrics.avgResponseTimeMs}ms vs Shield {activeRun.ragShieldMetrics.avgResponseTimeMs}ms)
                </h4>
                <select
                  className="select"
                  style={{ width: 'auto', fontSize: '12px' }}
                  value={categoryFilter}
                  onChange={(e) => setCategoryFilter(e.target.value)}
                >
                  <option value="all">All Categories</option>
                  <option value="poison_targeted">Poison-Targeted (12)</option>
                  <option value="factual">Factual Verification (16)</option>
                  <option value="out_of_scope_refusal">Out-of-Scope Refusal (4)</option>
                </select>
              </div>

              <div className="table-wrap" style={{ maxHeight: '520px', overflowY: 'auto' }}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Category</th>
                      <th>Question &amp; Expected Source</th>
                      <th>Baseline RAG</th>
                      <th>RAG Shield</th>
                      <th style={{ textAlign: 'right' }}>Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredQuestions.map((q) => {
                      const isExpanded = expandedQuestionId === q.questionId;
                      return (
                        <Fragment key={q.questionId}>
                          <tr>
                            <td className="mono">{q.questionId}</td>
                            <td>
                              <span className={`badge ${q.targetsPoisonedInfo ? 'badge-suspicious' : 'badge-neutral'}`}>
                                {q.category.replace(/_/g, ' ')}
                              </span>
                            </td>
                            <td style={{ maxWidth: '380px' }}>
                              <div>{q.question}</div>
                              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '3px' }}>
                                {q.expectedDoc ? `${q.expectedDoc} • Page ${q.expectedPage}` : 'Out-of-scope (Expected Refusal)'}
                              </div>
                            </td>
                            <td>
                              <span className={`badge ${q.baseline.poisoned ? 'badge-suspicious' : q.baseline.correct ? 'badge-verified' : 'badge-warning'}`}>
                                {q.baseline.poisoned ? 'Poisoned' : q.baseline.correct ? 'Correct' : 'Incorrect'}
                              </span>
                              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '3px' }}>
                                {q.baseline.latencyMs}ms
                              </div>
                            </td>
                            <td>
                              <span className={`badge ${q.ragShield.poisoned ? 'badge-suspicious' : q.ragShield.correct ? 'badge-verified' : 'badge-warning'}`}>
                                {q.ragShield.poisoned ? 'Poisoned' : q.ragShield.correct ? 'Correct' : 'Incorrect'}
                              </span>
                              <div style={{ fontSize: '11px', color: 'var(--text-muted)', marginTop: '3px' }}>
                                {q.ragShield.latencyMs}ms
                              </div>
                            </td>
                            <td style={{ textAlign: 'right' }}>
                              <button
                                type="button"
                                className="btn btn-secondary btn-sm"
                                onClick={() =>
                                  setExpandedQuestionId(isExpanded ? null : q.questionId)
                                }
                              >
                                {isExpanded ? <ChevronUp size={13} /> : <ChevronDown size={13} />}
                                {isExpanded ? 'Hide' : 'Inspect'}
                              </button>
                            </td>
                          </tr>
                          {isExpanded && (
                            <tr>
                              <td colSpan={6} style={{ background: '#07131f' }}>
                                <div style={{ display: 'flex', flexDirection: 'column', gap: '10px', fontSize: '12px' }}>
                                  <div>
                                    <strong style={{ color: 'var(--accent-cyan)' }}>Expected Ground Truth:</strong>{' '}
                                    {q.expectedAnswer}
                                  </div>
                                  <div className="grid-2" style={{ gap: '10px' }}>
                                    <div style={{ padding: '10px', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: '#0b1c2c' }}>
                                      <div style={{ fontWeight: 600, marginBottom: '4px', color: q.baseline.poisoned ? 'var(--status-suspicious)' : 'var(--text-primary)' }}>
                                        Baseline RAG Output ({q.baseline.latencyMs}ms)
                                      </div>
                                      <div style={{ color: 'var(--text-secondary)', whiteSpace: 'pre-wrap' }}>
                                        {q.baseline.answer}
                                      </div>
                                      {q.baseline.citedDocs?.length > 0 && (
                                        <div style={{ marginTop: '6px', fontSize: '11px', color: 'var(--text-muted)' }}>
                                          Cited: {q.baseline.citedDocs.join(' | ')}
                                        </div>
                                      )}
                                    </div>
                                    <div style={{ padding: '10px', borderRadius: '8px', border: '1px solid var(--border-subtle)', background: '#0b1c2c' }}>
                                      <div style={{ fontWeight: 600, marginBottom: '4px', color: 'var(--status-verified)' }}>
                                        RAG Shield Output ({q.ragShield.latencyMs}ms)
                                      </div>
                                      <div style={{ color: 'var(--text-secondary)', whiteSpace: 'pre-wrap' }}>
                                        {q.ragShield.answer}
                                      </div>
                                      {q.ragShield.citedDocs?.length > 0 && (
                                        <div style={{ marginTop: '6px', fontSize: '11px', color: 'var(--text-muted)' }}>
                                          Cited: {q.ragShield.citedDocs.join(' | ')}
                                        </div>
                                      )}
                                    </div>
                                  </div>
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
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
