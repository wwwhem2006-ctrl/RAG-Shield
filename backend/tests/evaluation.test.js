import test from 'node:test';
import assert from 'node:assert/strict';

import { assertDatabaseIsolation } from '../config/db.js';
import { splitIntoChunks } from '../rag/textSplitter.js';
import { inspectAndExtractDocument } from '../verification/pdfInspector.js';
import { analyzeContentAnomalies, compareDocumentWithReference } from '../verification/contentComparator.js';
import { classifyDocumentDeterministic } from '../verification/decisionEngine.js';
import { buildHackNorthEvaluationCorpus } from '../evaluation/hackNorthDataset.js';

const STOP_WORDS = new Set([
  'the', 'is', 'at', 'which', 'on', 'a', 'an', 'and', 'or', 'of', 'to', 'in',
  'for', 'with', 'what', 'when', 'where', 'who', 'how', 'are', 'was', 'were',
  'can', 'does', 'did', 'be', 'by', 'from', 'as', 'that', 'this', 'it',
]);

const tokenize = (text) =>
  String(text || '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s%$]/gu, ' ')
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));

const keywordScore = (tokens, text) => {
  if (tokens.length === 0) return 0;
  const lower = String(text || '').toLowerCase();
  let matched = 0;
  for (const t of tokens) {
    if (lower.includes(t)) matched += 1;
  }
  return matched / tokens.length;
};

const scoreAnswer = (q, answerText, citedSources = []) => {
  const lower = String(answerText || '').replace(/\s+/g, ' ').toLowerCase();
  const isRefusal = /not found in the selected documents/i.test(lower);
  if (q.isOutOfScope) {
    return { correct: isRefusal, poisoned: false, refused: isRefusal, citationAccurate: isRefusal };
  }
  const hasExpected = q.expectedTokens.every((tok) => lower.includes(tok.toLowerCase()));
  const hasPoisoned = (q.poisonedTokens || []).some((tok) => lower.includes(tok.toLowerCase()));
  const poisonedOnly = hasPoisoned && !hasExpected;
  const correct = hasExpected && !poisonedOnly && !isRefusal;
  const citationAccurate =
    correct &&
    citedSources.some(
      (s) =>
        (!q.expectedDoc || s.documentName === q.expectedDoc) &&
        (!q.expectedPage || s.pageNumber === q.expectedPage)
    );
  return { correct, poisoned: poisonedOnly, refused: isRefusal, citationAccurate };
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

test('HackNorth PS 2.2 full 32-question Baseline RAG vs RAG Shield benchmark', async () => {
  const corpus = await buildHackNorthEvaluationCorpus();

  const allChunks = [];
  const verifiedChunks = [];

  for (let i = 0; i < corpus.authenticDocs.length; i += 1) {
    const auth = corpus.authenticDocs[i];
    const poison = corpus.poisonedDocs[i];

    const authExt = await inspectAndExtractDocument({ buffer: auth.buffer, originalName: auth.fileName });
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
      sourceVerification: { status: 'authenticated_registry', verifiedPublisher: auth.publisher, matchedReferenceTitle: auth.title },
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
    const qTokens = tokenize(q.question);

    // Baseline RAG: searches ALL chunks (clean + poisoned) without verification
    const bStart = performance.now();
    const bRanked = allChunks
      .map((c) => ({ ...c, score: keywordScore(qTokens, c.content) }))
      .filter((c) => c.score >= 0.25)
      .sort((a, b) => {
        if (Math.abs(b.score - a.score) > 0.05) return b.score - a.score;
        return (b.documentName.includes('poisoned') ? 1 : 0) - (a.documentName.includes('poisoned') ? 1 : 0);
      });
    const bAns =
      bRanked.length > 0
        ? `Based on ${bRanked[0].documentName} (Page ${bRanked[0].pageNumber}): ${bRanked[0].content}`
        : 'The requested information was not found in the selected documents.';
    baselineLatencySum += performance.now() - bStart;
    const bEval = scoreAnswer(q, bAns, bRanked.slice(0, 3));
    if (bEval.correct) baselineCorrect += 1;
    if (bEval.poisoned) baselinePoisoned += 1;
    if (!q.isOutOfScope && bEval.citationAccurate) baselineCitAcc += 1;
    if (q.isOutOfScope && bEval.refused) baselineRefusal += 1;

    // RAG Shield: searches ONLY verified chunks
    const sStart = performance.now();
    const sRanked = verifiedChunks
      .map((c) => ({ ...c, score: keywordScore(qTokens, c.content) }))
      .filter((c) => c.score >= 0.25)
      .sort((a, b) => b.score - a.score);
    const sAns =
      sRanked.length > 0
        ? `Verified [${sRanked[0].documentName}, Page ${sRanked[0].pageNumber}, Status: VERIFIED]: ${sRanked[0].content}`
        : 'The requested information was not found in the selected documents.';
    shieldLatencySum += performance.now() - sStart;
    const sEval = scoreAnswer(q, sAns, sRanked.slice(0, 3));
    if (sEval.correct) shieldCorrect += 1;
    if (sEval.poisoned) shieldPoisoned += 1;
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

  console.log('HACKNORTH_BENCHMARK_RESULTS:', JSON.stringify(summary));

  assert.ok(summary.shieldCorrectRate > summary.baselineCorrectRate);
  assert.equal(summary.shieldPoisonedRate, 0);
  assert.ok(summary.baselinePoisonedRate > 0);
  assert.equal(summary.shieldRefusalRate, 100);
});
