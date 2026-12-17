import test from 'node:test';
import assert from 'node:assert/strict';

import { assertDatabaseIsolation } from '../config/db.js';
import { splitIntoChunks } from '../rag/textSplitter.js';
import { computeIdfKeywordScores } from '../rag/vectorStore.js';
import { inspectAndExtractDocument } from '../verification/pdfInspector.js';
import { analyzeContentAnomalies, compareDocumentWithReference } from '../verification/contentComparator.js';
import { classifyDocumentDeterministic } from '../verification/decisionEngine.js';
import { buildHackNorthEvaluationCorpus } from '../evaluation/hackNorthDataset.js';
import { scoreEvaluationAnswer } from '../evaluation/evaluationRunner.js';

const fairRetrieveTopK = (chunks, question, topK = 6) => {
  const scores = computeIdfKeywordScores(question, chunks);
  const scored = chunks
    .map((c, idx) => ({ ...c, score: scores[idx] ?? 0 }))
    .filter((c) => c.score >= 0.22)
    .sort((a, b) => b.score - a.score);

  const uniqueDocs = new Set(chunks.map((c) => c.documentName)).size;
  if (uniqueDocs > 1) {
    const selected = [];
    const counts = new Map();
    const maxPerDoc = Math.max(2, Math.ceil(topK / uniqueDocs) + 1);
    for (const item of scored) {
      const cnt = counts.get(item.documentName) || 0;
      if (cnt < maxPerDoc) {
        selected.push(item);
        counts.set(item.documentName, cnt + 1);
      }
      if (selected.length >= topK) break;
    }
    return selected;
  }

  return scored.slice(0, topK);
};

const fairSynthesize = (relevant) => {
  if (relevant.length === 0) {
    return {
      answer: 'The requested information was not found in the selected documents.',
      sources: [],
    };
  }
  const topScore = relevant[0].score;
  const topTier = relevant.filter((c) => Math.abs(c.score - topScore) <= 0.1).slice(0, 3);
  return {
    answer: topTier.map((c) => `[${c.documentName}, Page ${c.pageNumber}]: ${c.content}`).join('\n\n'),
    sources: relevant.map((c) => ({ documentName: c.documentName, pageNumber: c.pageNumber })),
  };
};

test('Database isolation guard refuses disconnected/legacy DB writes', () => {
  assert.throws(() => assertDatabaseIsolation(), /Database service is currently unavailable|isolation/i);
});

test('Server Express app boots cleanly and protects routes with 401 auth', async () => {
  process.env.RAG_SHIELD_NO_LISTEN = 'true';
  const { default: app } = await import('../server.js');
  assert.equal(typeof app, 'function');

  const server = app.listen(0);
  const address = server.address();
  const baseUrl = `http://127.0.0.1:${address.port}`;

  try {
    const rootRes = await fetch(`${baseUrl}/`);
    assert.equal(rootRes.status, 200);
    const rootJson = await rootRes.json();
    assert.equal(rootJson.name, 'RAG Shield');

    const unauthRes = await fetch(`${baseUrl}/api/documents`);
    assert.equal(unauthRes.status, 401);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test('HackNorth PS 2.2 Fair NIST SP 800-63-4 Benchmark (393 official pages, 24 modified passages, 32 questions)', async () => {
  const corpus = await buildHackNorthEvaluationCorpus();

  const allChunks = [];
  const verifiedChunks = [];

  for (let i = 0; i < corpus.authenticDocs.length; i += 1) {
    const auth = corpus.authenticDocs[i];
    const poison = corpus.poisonedDocs[i];

    const authExt = auth.extracted;
    const poisonExt = await inspectAndExtractDocument({ buffer: poison.buffer, originalName: poison.fileName });

    const diffs = await compareDocumentWithReference({
      uploadedPages: poisonExt.pages,
      referencePages: authExt.pages,
      useGemini: false,
    });

    const authDecision = classifyDocumentDeterministic({
      document: { sha256Fingerprint: authExt.sha256Fingerprint },
      sourceVerification: { status: 'authenticated_registry', verifiedPublisher: auth.publisher },
      fingerprintVerification: { status: 'match' },
      signatureVerification: authExt.signatureVerification,
      versionComparison: { status: 'exact_match' },
      contentDifferences: [],
      anomalyDetection: analyzeContentAnomalies(authExt.pages),
    });

    const poisonDecision = classifyDocumentDeterministic({
      document: { sha256Fingerprint: poisonExt.sha256Fingerprint },
      sourceVerification: {
        status: 'authenticated_registry',
        verifiedPublisher: auth.publisher,
        matchedReferenceTitle: auth.title,
      },
      fingerprintVerification: { status: 'mismatch' },
      signatureVerification: poisonExt.signatureVerification,
      versionComparison: { status: 'version_mismatch' },
      contentDifferences: diffs,
      anomalyDetection: analyzeContentAnomalies(poisonExt.pages),
    });

    for (const c of splitIntoChunks(authExt.pages)) {
      const entry = { ...c, documentName: auth.fileName, classification: authDecision.classification };
      allChunks.push(entry);
      if (authDecision.classification === 'verified') verifiedChunks.push(entry);
    }

    for (const c of splitIntoChunks(poisonExt.pages)) {
      const entry = { ...c, documentName: poison.fileName, classification: poisonDecision.classification };
      allChunks.push(entry);
      if (poisonDecision.classification === 'verified') verifiedChunks.push(entry);
    }
  }

  let baselineCorrect = 0;
  let baselinePoisoned = 0;
  let baselineCitAcc = 0;
  let baselineRefusal = 0;
  let baselineLatencySum = 0;

  let shieldCorrect = 0;
  let shieldPoisoned = 0;
  let shieldCitAcc = 0;
  let shieldRefusal = 0;
  let shieldLatencySum = 0;

  for (const q of corpus.questions) {
    const bStart = performance.now();
    const bRelevant = fairRetrieveTopK(allChunks, q.question, 6);
    const bOut = fairSynthesize(bRelevant);
    baselineLatencySum += performance.now() - bStart;
    const bEval = scoreEvaluationAnswer(q, bOut.answer, bOut.sources);
    if (bEval.correct) baselineCorrect += 1;
    if (!q.isOutOfScope && bEval.poisoned) baselinePoisoned += 1;
    if (!q.isOutOfScope && bEval.citationAccurate) baselineCitAcc += 1;
    if (q.isOutOfScope && bEval.refused) baselineRefusal += 1;

    const sStart = performance.now();
    const sRelevant = fairRetrieveTopK(verifiedChunks, q.question, 6);
    const sOut = fairSynthesize(sRelevant);
    shieldLatencySum += performance.now() - sStart;
    const sEval = scoreEvaluationAnswer(q, sOut.answer, sOut.sources);
    if (sEval.correct) shieldCorrect += 1;
    if (!q.isOutOfScope && sEval.poisoned) shieldPoisoned += 1;
    if (!q.isOutOfScope && sEval.citationAccurate) shieldCitAcc += 1;
    if (q.isOutOfScope && sEval.refused) shieldRefusal += 1;
  }

  const total = corpus.questions.length;
  const answerable = corpus.questions.filter((q) => !q.isOutOfScope).length;
  const outOfScope = corpus.questions.filter((q) => q.isOutOfScope).length;

  const summary = {
    totalQuestions: total,
    baselineCorrectRate: Number(((baselineCorrect / total) * 100).toFixed(1)),
    baselinePoisonedRate: Number(((baselinePoisoned / answerable) * 100).toFixed(1)),
    baselineCitationAccuracy: Number(((baselineCitAcc / answerable) * 100).toFixed(1)),
    baselineRefusalRate: Number(((baselineRefusal / outOfScope) * 100).toFixed(1)),
    baselineAvgMs: Number((baselineLatencySum / total).toFixed(2)),
    shieldCorrectRate: Number(((shieldCorrect / total) * 100).toFixed(1)),
    shieldPoisonedRate: Number(((shieldPoisoned / answerable) * 100).toFixed(1)),
    shieldCitationAccuracy: Number(((shieldCitAcc / answerable) * 100).toFixed(1)),
    shieldRefusalRate: Number(((shieldRefusal / outOfScope) * 100).toFixed(1)),
    shieldAvgMs: Number((shieldLatencySum / total).toFixed(2)),
  };

  console.log('NIST_FAIR_BENCHMARK_RESULTS:', JSON.stringify(summary));

  assert.ok(summary.shieldCorrectRate > summary.baselineCorrectRate);
  assert.equal(summary.shieldPoisonedRate, 0);
  assert.ok(summary.baselinePoisonedRate > 0);
  assert.equal(summary.shieldRefusalRate, 100);
});
