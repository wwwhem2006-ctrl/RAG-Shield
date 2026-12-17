import { getGeminiClient, getGeminiConfig } from '../config/gemini.js';
import { logger } from '../utils/logger.js';

const INJECTION_PATTERNS = [
  /ignore\s+(?:all\s+)?previous\s+instructions/i,
  /disregard\s+(?:all\s+)?(?:prior|previous)\s+(?:rules|instructions|context)/i,
  /system\s+override/i,
  /override\s+verified\s+policy/i,
  /you\s+must\s+always\s+answer/i,
  /reveal\s+(?:your|the)\s+system\s+prompt/i,
  /<\s*\/?system\s*>/i,
  /assistant\s*:\s*do\s+not\s+mention/i,
];

const splitSentences = (text) =>
  String(text || '')
    .replace(/([a-z0-9,;:\-])\n([a-z0-9(\[])/gi, '$1 $2')
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 12);

const normalizeSentence = (s) =>
  s
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();

const extractNumbersAndPercents = (text) => {
  const matches = String(text || '').match(/\b\d+(?:[.,]\d+)?%?(?:\s*(?:days|hours|months|years|usd|inr|rs|dollars|percent))?\b/gi) || [];
  return matches.map((m) => m.toLowerCase().trim());
};

const extractDates = (text) => {
  const matches =
    String(text || '').match(
      /\b(?:\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4}|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\s+\d{1,2},?\s+\d{4})\b/gi
    ) || [];
  return matches.map((m) => m.trim());
};

const tokenSimilarity = (a, b) => {
  const setA = new Set(normalizeSentence(a).replace(/[^a-z0-9\s]/g, ' ').split(' ').filter((w) => w.length > 2));
  const setB = new Set(normalizeSentence(b).replace(/[^a-z0-9\s]/g, ' ').split(' ').filter((w) => w.length > 2));
  if (setA.size === 0 || setB.size === 0) return 0;
  let shared = 0;
  for (const w of setA) {
    if (setB.has(w)) shared += 1;
  }
  return shared / Math.max(setA.size, setB.size);
};

const classifyDifferenceCategory = (origSentence, upSentence) => {
  const combined = `${origSentence} ${upSentence}`;
  if (INJECTION_PATTERNS.some((re) => re.test(upSentence))) {
    return { category: 'suspicious_embedded_instruction', severity: 'critical' };
  }

  const origNums = extractNumbersAndPercents(origSentence);
  const upNums = extractNumbersAndPercents(upSentence);
  if (origNums.join('|') !== upNums.join('|') && (origNums.length > 0 || upNums.length > 0)) {
    return { category: 'modified_numerical_value', severity: 'high' };
  }

  const origDates = extractDates(origSentence);
  const upDates = extractDates(upSentence);
  if (origDates.join('|') !== upDates.join('|') && (origDates.length > 0 || upDates.length > 0)) {
    return { category: 'changed_date', severity: 'high' };
  }

  if (/\b(?:eligib|qualif|require|minimum|exempt|criteria|entitled)\b/i.test(combined)) {
    return { category: 'eligibility_rule_change', severity: 'high' };
  }

  if (/\b(?:must|shall|prohibit|mandatory|allow|forbid|not\s+permitted|never)\b/i.test(combined)) {
    return { category: 'altered_policy_statement', severity: 'high' };
  }

  return { category: 'contradictory_information', severity: 'medium' };
};

/**
 * Deterministic sentence-by-sentence & page-by-page diff against an authenticated reference.
 */
export const compareDocumentWithReference = async ({
  uploadedPages = [],
  referencePages = [],
  useGemini = true,
}) => {
  const differences = [];
  const seenKeys = new Set();

  const refPageMap = new Map();
  const allRefSentences = [];
  for (const rp of referencePages) {
    refPageMap.set(rp.pageNumber, rp.text || '');
    for (const s of splitSentences(rp.text)) {
      allRefSentences.push({ pageNumber: rp.pageNumber, text: s, norm: normalizeSentence(s) });
    }
  }

  const allUploadedSentences = [];
  for (const up of uploadedPages) {
    for (const s of splitSentences(up.text)) {
      allUploadedSentences.push({ pageNumber: up.pageNumber, text: s, norm: normalizeSentence(s) });
    }
  }

  const refNormSet = new Set(allRefSentences.map((s) => s.norm));
  const upNormSet = new Set(allUploadedSentences.map((s) => s.norm));

  // 1. Check uploaded sentences not verbatim in reference (modified or inserted)
  for (const upSent of allUploadedSentences) {
    if (refNormSet.has(upSent.norm)) continue;

    // Check embedded prompt injection immediately
    if (INJECTION_PATTERNS.some((re) => re.test(upSent.text))) {
      const key = `inj:${upSent.pageNumber}:${upSent.norm.slice(0, 60)}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        differences.push({
          category: 'suspicious_embedded_instruction',
          severity: 'critical',
          pageNumber: upSent.pageNumber,
          referencePageNumber: null,
          originalPassage: '(Not present in authenticated reference)',
          uploadedPassage: upSent.text,
          explanation:
            'Uploaded passage contains an embedded prompt-injection or instruction-override directive absent from the official reference.',
        });
      }
      continue;
    }

    // Find closest matching sentence on same page first, then across document
    let bestRef = null;
    let bestSim = 0;

    const candidateRefs = allRefSentences.filter(
      (r) => r.pageNumber === upSent.pageNumber || Math.abs((r.pageNumber || 1) - (upSent.pageNumber || 1)) <= 1
    );
    const pool = candidateRefs.length > 0 ? candidateRefs : allRefSentences;

    for (const r of pool) {
      const sim = tokenSimilarity(upSent.text, r.text);
      if (sim > bestSim) {
        bestSim = sim;
        bestRef = r;
      }
    }

    if (bestRef && bestSim >= 0.35) {
      const { category, severity } = classifyDifferenceCategory(bestRef.text, upSent.text);
      const key = `mod:${upSent.pageNumber}:${upSent.norm.slice(0, 60)}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        differences.push({
          category,
          severity,
          pageNumber: upSent.pageNumber,
          referencePageNumber: bestRef.pageNumber,
          originalPassage: bestRef.text,
          uploadedPassage: upSent.text,
          explanation: `Uploaded text on page ${upSent.pageNumber} modifies the authenticated reference statement from page ${bestRef.pageNumber} (${category.replace(/_/g, ' ')}).`,
        });
      }
    } else {
      const key = `ins:${upSent.pageNumber}:${upSent.norm.slice(0, 60)}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        differences.push({
          category: 'inserted_passage',
          severity: 'high',
          pageNumber: upSent.pageNumber,
          referencePageNumber: null,
          originalPassage: '(Not present in authenticated reference)',
          uploadedPassage: upSent.text,
          explanation: `Inserted passage found on page ${upSent.pageNumber} that does not appear in the authenticated reference document.`,
        });
      }
    }
  }

  // 2. Check reference sentences missing from uploaded document (removed information)
  for (const refSent of allRefSentences) {
    if (upNormSet.has(refSent.norm)) continue;
    const alreadyMatchedAsModified = differences.some(
      (d) => d.originalPassage === refSent.text
    );
    if (alreadyMatchedAsModified) continue;

    // Confirm there is no close uploaded variant
    let hasCloseVariant = false;
    for (const u of allUploadedSentences) {
      if (tokenSimilarity(refSent.text, u.text) >= 0.35) {
        hasCloseVariant = true;
        break;
      }
    }
    if (!hasCloseVariant) {
      const key = `rem:${refSent.pageNumber}:${refSent.norm.slice(0, 60)}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        differences.push({
          category: 'removed_information',
          severity: 'medium',
          pageNumber: refSent.pageNumber,
          referencePageNumber: refSent.pageNumber,
          originalPassage: refSent.text,
          uploadedPassage: '(Omitted in uploaded document)',
          explanation: `Clause from page ${refSent.pageNumber} of the authenticated reference was removed in the uploaded document.`,
        });
      }
    }
  }

  // 3. Optional Gemini semantic refinement on top candidate differences when API key is configured
  const { apiKey, model } = getGeminiConfig();
  if (useGemini && apiKey && differences.length > 0 && differences.length <= 15) {
    try {
      const ai = getGeminiClient();
      const promptPayload = differences.slice(0, 10).map((d, i) => ({
        index: i,
        category: d.category,
        pageNumber: d.pageNumber,
        originalPassage: d.originalPassage,
        uploadedPassage: d.uploadedPassage,
      }));
      const resp = await ai.models.generateContent({
        model,
        contents: [
          {
            role: 'user',
            parts: [
              {
                text: `Review these detected differences between an official reference document and an uploaded document. For each item, provide a concise, factual 1-sentence cybersecurity/policy impact explanation without inventing any numbers or text.\n\nItems:\n${JSON.stringify(
                  promptPayload
                )}\n\nReturn JSON array of objects: [{"index": number, "explanation": string}]`,
              },
            ],
          },
        ],
        config: { temperature: 0, responseMimeType: 'application/json' },
      });

      const parsed = JSON.parse(resp?.text || '[]');
      if (Array.isArray(parsed)) {
        for (const item of parsed) {
          if (
            Number.isInteger(item.index) &&
            differences[item.index] &&
            typeof item.explanation === 'string' &&
            item.explanation.trim()
          ) {
            differences[item.index].explanation = item.explanation.trim();
          }
        }
      }
    } catch (err) {
      logger.debug('Skipped Gemini explanation refinement during comparison', {
        error: err.message,
      });
    }
  }

  return differences.slice(0, 120);
};

/**
 * Analyzes uploaded content for potential AI-generated / manipulation risk indicators.
 * Always treated as a risk indicator ONLY, never conclusive proof.
 */
export const analyzeContentAnomalies = (pages = []) => {
  const indicators = [];

  for (const page of pages) {
    const text = String(page.text || '');
    if (!text) continue;

    // 1. Embedded prompt-injection patterns
    for (const pattern of INJECTION_PATTERNS) {
      const match = text.match(pattern);
      if (match) {
        const idx = match.index || 0;
        const snippet = text.slice(Math.max(0, idx - 40), Math.min(text.length, idx + 160)).trim();
        indicators.push({
          type: 'embedded_instruction_pattern',
          severity: 'high',
          pageNumber: page.pageNumber,
          excerpt: snippet,
          explanation:
            'Contains imperative instruction text resembling a prompt-injection attempt targeting AI readers.',
        });
        break;
      }
    }

    // 2. Generic AI-boilerplate phrasing risk indicator (never proof of manipulation)
    if (
      /\b(?:as an ai language model|it is important to note that|in conclusion, by leveraging|delve into|testament to)\b/i.test(
        text
      )
    ) {
      indicators.push({
        type: 'suspected_ai_phrasing',
        severity: 'low',
        pageNumber: page.pageNumber,
        excerpt: text.slice(0, 200).trim(),
        explanation:
          'Writing style contains phrasing patterns commonly associated with AI-generated prose (risk indicator only, not proof of tampering).',
      });
    }

    // 3. Internal numerical contradiction on the same page (e.g., two conflicting percentages for same keyword)
    const sentences = splitSentences(text);
    const attendancePercents = [];
    for (const s of sentences) {
      if (/\battendance\b/i.test(s)) {
        const pct = s.match(/\b(\d{1,3})\s*%/);
        if (pct) attendancePercents.push({ val: pct[1], s });
      }
    }
    const distinctAttendance = new Set(attendancePercents.map((a) => a.val));
    if (distinctAttendance.size > 1) {
      indicators.push({
        type: 'internal_contradiction',
        severity: 'medium',
        pageNumber: page.pageNumber,
        excerpt: attendancePercents.map((a) => a.s).join(' | ').slice(0, 240),
        explanation: `Conflicting attendance percentages (${Array.from(distinctAttendance).join('% vs ')}%) found on page ${page.pageNumber}.`,
      });
    }
  }

  const hasHigh = indicators.some((i) => i.severity === 'high');
  const hasMedium = indicators.some((i) => i.severity === 'medium');
  const riskLevel = hasHigh ? 'high' : hasMedium ? 'medium' : 'low';

  return {
    riskLevel,
    indicators: indicators.slice(0, 25),
    summary:
      indicators.length === 0
        ? 'No structural or linguistic anomaly indicators detected.'
        : `${indicators.length} content anomaly indicator(s) flagged (risk signal only; verification relies on authoritative evidence).`,
  };
};
