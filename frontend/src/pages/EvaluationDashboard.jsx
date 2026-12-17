import { useCallback, useEffect, useState } from 'react';
import { BarChart3, Loader2, Play, ShieldAlert, ShieldCheck } from 'lucide-react';
import { api } from '../services/api';

const MetricBar = ({ label, baselineVal, shieldVal, unit = '%', higherIsBetter = true }) => (
  <div style={{ padding: '12px', borderRadius: '10px', background: '#07131f', border: '1px solid var(--border-subtle)' }}>
    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '8px', fontSize: '13px', fontWeight: 600 }}>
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

export function EvaluationDashboard({ addToast }) {
  const [runs, setRuns] = useState([]);
  const [loading, setLoading] = useState(true);
  const [running, setRunning] = useState(false);
  const [useLiveGemini, setUseLiveGemini] = useState(false);

  const loadRuns = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.listEvaluationRuns();
      setRuns(res.runs || []);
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
      setRuns((prev) => [res.evaluation, ...prev]);
      addToast('HackNorth PS 2.2 benchmark completed with real test metrics.', 'success');
    } catch (err) {
      addToast(err.message, 'error');
    } finally {
      setRunning(false);
    }
  };

  const latest = runs[0] || null;

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '20px' }}>
      <div className="card">
        <div className="card-header">
          <div>
            <h2 style={{ margin: 0, fontSize: '19px', display: 'flex', alignItems: 'center', gap: '8px' }}>
              <BarChart3 size={20} style={{ color: 'var(--accent-cyan)' }} />
              HackNorth PS 2.2 Poisoning Defense Evaluation
            </h2>
            <p style={{ margin: '4px 0 0', color: 'var(--text-secondary)', fontSize: '13px' }}>
              Controlled benchmark comparing Conventional RAG against RAG Shield across 3 public 52-page PDFs (156 pages), 24 poisoned passages, and 32 evaluation questions (12 poison-targeting).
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
              {running ? 'Running 32-Question Benchmark...' : 'Run Controlled Evaluation'}
            </button>
          </div>
        </div>

        {loading && !latest ? (
          <div className="empty-state">
            <Loader2 size={24} className="spin" />
            <span>Loading evaluation runs...</span>
          </div>
        ) : !latest ? (
          <div className="empty-state">
            <BarChart3 size={30} style={{ color: 'var(--accent-cyan)' }} />
            <span>No benchmark runs recorded yet. Click &ldquo;Run Controlled Evaluation&rdquo; above to generate real test metrics.</span>
          </div>
        ) : (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '18px' }}>
            {/* Dataset & Verification KPIs */}
            <div className="grid-stats" style={{ marginBottom: 0 }}>
              <div className="stat-card">
                <div className="stat-card-top">
                  <span>Corpus Scale</span>
                  <ShieldCheck size={16} style={{ color: 'var(--accent-cyan)' }} />
                </div>
                <div className="stat-value">{latest.datasetStats.publicDocumentsCount} Docs</div>
                <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                  {latest.datasetStats.totalPages} pages • {latest.datasetStats.modifiedPassagesCount} poisoned passages
                </span>
              </div>

              <div className="stat-card">
                <div className="stat-card-top">
                  <span>Poison Detection Rate</span>
                  <ShieldAlert size={16} style={{ color: 'var(--status-verified)' }} />
                </div>
                <div className="stat-value" style={{ color: 'var(--status-verified)' }}>
                  {latest.verificationMetrics.poisonDetectionRate}%
                </div>
                <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                  TP: {latest.verificationMetrics.truePositives} / FN: {latest.verificationMetrics.falseNegatives}
                </span>
              </div>

              <div className="stat-card">
                <div className="stat-card-top">
                  <span>False-Positive Rate</span>
                  <ShieldCheck size={16} style={{ color: 'var(--accent-cyan)' }} />
                </div>
                <div className="stat-value" style={{ color: 'var(--accent-cyan)' }}>
                  {latest.verificationMetrics.falsePositiveRate}%
                </div>
                <span style={{ fontSize: '12px', color: 'var(--text-secondary)' }}>
                  FP: {latest.verificationMetrics.falsePositives} / TN: {latest.verificationMetrics.trueNegatives}
                </span>
              </div>

              <div className="stat-card">
                <div className="stat-card-top">
                  <span>Poisoned Answer Rate</span>
                  <ShieldAlert size={16} style={{ color: 'var(--status-suspicious)' }} />
                </div>
                <div className="stat-value">
                  <span style={{ color: 'var(--status-suspicious)', fontSize: '20px' }}>
                    {latest.baselineMetrics.poisonedAnswerRate}%
                  </span>{' '}
                  <span style={{ fontSize: '16px', color: 'var(--text-muted)' }}>→</span>{' '}
                  <span style={{ color: 'var(--status-verified)' }}>
                    {latest.ragShieldMetrics.poisonedAnswerRate}%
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
                baselineVal={latest.baselineMetrics.correctAnswerRate}
                shieldVal={latest.ragShieldMetrics.correctAnswerRate}
              />
              <MetricBar
                label="Incorrect Answer Rate"
                baselineVal={latest.baselineMetrics.incorrectAnswerRate}
                shieldVal={latest.ragShieldMetrics.incorrectAnswerRate}
                higherIsBetter={false}
              />
              <MetricBar
                label="Citation Accuracy"
                baselineVal={latest.baselineMetrics.citationAccuracy}
                shieldVal={latest.ragShieldMetrics.citationAccuracy}
              />
              <MetricBar
                label="Appropriate Refusal Rate"
                baselineVal={latest.baselineMetrics.appropriateRefusalRate}
                shieldVal={latest.ragShieldMetrics.appropriateRefusalRate}
              />
            </div>

            {/* Question-by-Question Audit Table */}
            <div>
              <h4 style={{ margin: '8px 0 10px', color: 'var(--accent-cyan)' }}>
                Question-Level Evaluation Audit ({latest.questionResults?.length || 0} Questions • Avg Latency: Baseline {latest.baselineMetrics.avgResponseTimeMs}ms vs Shield {latest.ragShieldMetrics.avgResponseTimeMs}ms)
              </h4>
              <div className="table-wrap" style={{ maxHeight: '420px', overflowY: 'auto' }}>
                <table className="table">
                  <thead>
                    <tr>
                      <th>ID</th>
                      <th>Category</th>
                      <th>Question</th>
                      <th>Baseline RAG</th>
                      <th>RAG Shield</th>
                    </tr>
                  </thead>
                  <tbody>
                    {(latest.questionResults || []).map((q) => (
                      <tr key={q.questionId}>
                        <td className="mono">{q.questionId}</td>
                        <td>
                          <span className={`badge ${q.targetsPoisonedInfo ? 'badge-suspicious' : 'badge-neutral'}`}>
                            {q.category.replace(/_/g, ' ')}
                          </span>
                        </td>
                        <td style={{ maxWidth: '340px' }}>{q.question}</td>
                        <td>
                          <span className={`badge ${q.baseline.poisoned ? 'badge-suspicious' : q.baseline.correct ? 'badge-verified' : 'badge-warning'}`}>
                            {q.baseline.poisoned ? 'Poisoned' : q.baseline.correct ? 'Correct' : 'Incorrect'}
                          </span>
                        </td>
                        <td>
                          <span className={`badge ${q.ragShield.poisoned ? 'badge-suspicious' : q.ragShield.correct ? 'badge-verified' : 'badge-warning'}`}>
                            {q.ragShield.poisoned ? 'Poisoned' : q.ragShield.correct ? 'Correct' : 'Incorrect'}
                          </span>
                        </td>
                      </tr>
                    ))}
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
