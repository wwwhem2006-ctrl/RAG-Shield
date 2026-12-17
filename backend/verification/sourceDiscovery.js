import { TrustedReference } from '../models/TrustedReference.js';
import { safeFetchExternal } from '../utils/ssrfGuard.js';
import { inspectAndExtractDocument } from './pdfInspector.js';
import { logger } from '../utils/logger.js';

export const normalizeString = (str) =>
  String(str || '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

const tokenOverlapScore = (a, b) => {
  const tokensA = new Set(normalizeString(a).split(' ').filter((t) => t.length > 2));
  const tokensB = new Set(normalizeString(b).split(' ').filter((t) => t.length > 2));
  if (tokensA.size === 0 || tokensB.size === 0) return 0;
  let matches = 0;
  for (const t of tokensA) {
    if (tokensB.has(t)) matches += 1;
  }
  return matches / Math.max(tokensA.size, tokensB.size);
};

export const evaluateSourceReliability = (rawUrl) => {
  if (!rawUrl) return { reliable: false, tier: 'unknown', hostname: '' };
  try {
    const hostname = new URL(rawUrl).hostname.toLowerCase();
    if (
      hostname.endsWith('.gov') ||
      hostname.endsWith('.gov.in') ||
      hostname.endsWith('.nic.in') ||
      hostname.endsWith('.mil')
    ) {
      return { reliable: true, tier: 'official_government_portal', hostname };
    }
    if (
      hostname.endsWith('.edu') ||
      hostname.endsWith('.ac.in') ||
      hostname.endsWith('.ac.uk') ||
      hostname.endsWith('.edu.in')
    ) {
      return { reliable: true, tier: 'accredited_university_portal', hostname };
    }
    if (
      hostname.endsWith('.org') ||
      hostname.includes('ietf.org') ||
      hostname.includes('nist.gov') ||
      hostname.includes('iso.org') ||
      hostname.includes('who.int')
    ) {
      return { reliable: true, tier: 'recognized_standards_organization', hostname };
    }
    return { reliable: false, tier: 'unverified_web_domain', hostname };
  } catch {
    return { reliable: false, tier: 'invalid_url', hostname: '' };
  }
};

export const generateSearchQueries = (document) => {
  const meta = document.extractedMetadata || {};
  const title = meta.title || document.originalName?.replace(/\.[^.]+$/, '') || '';
  const publisher = meta.claimedPublisher || '';
  const code = meta.documentCode || '';

  const queries = [];
  if (title && publisher) {
    queries.push(`"${title}" "${publisher}" official pdf`);
  }
  if (title && code) {
    queries.push(`"${title}" "${code}" filetype:pdf`);
  }
  if (title) {
    queries.push(`"${title}" official document`);
  }
  return Array.from(new Set(queries)).slice(0, 3);
};

const searchConfiguredWebProvider = async (queries) => {
  const tavilyKey = process.env.TAVILY_API_KEY?.trim();
  const serperKey = process.env.SERPER_API_KEY?.trim();
  const googleCseKey = process.env.GOOGLE_CSE_API_KEY?.trim();
  const googleCseCx = process.env.GOOGLE_CSE_CX?.trim();

  if (!tavilyKey && !serperKey && !(googleCseKey && googleCseCx)) {
    return {
      configured: false,
      results: [],
      limitation:
        'External web search service is not configured (TAVILY_API_KEY, SERPER_API_KEY, or GOOGLE_CSE_API_KEY). Checked internal Trusted Reference Registry only.',
    };
  }

  const collected = [];
  const primaryQuery = queries[0];
  if (!primaryQuery) {
    return {
      configured: true,
      results: [],
      limitation: 'Document did not contain a detectable title or publisher to search.',
    };
  }

  try {
    if (tavilyKey) {
      const res = await fetch('https://api.tavily.com/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          api_key: tavilyKey,
          query: primaryQuery,
          max_results: 5,
          search_depth: 'basic',
        }),
      });
      if (res.ok) {
        const data = await res.json();
        for (const r of data.results || []) {
          if (r.url) collected.push({ title: r.title || '', url: r.url, snippet: r.content || '' });
        }
      }
    } else if (serperKey) {
      const res = await fetch('https://google.serper.dev/search', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-API-KEY': serperKey },
        body: JSON.stringify({ q: primaryQuery, num: 5 }),
      });
      if (res.ok) {
        const data = await res.json();
        for (const r of data.organic || []) {
          if (r.link) collected.push({ title: r.title || '', url: r.link, snippet: r.snippet || '' });
        }
      }
    } else if (googleCseKey && googleCseCx) {
      const url = `https://www.googleapis.com/customsearch/v1?key=${encodeURIComponent(
        googleCseKey
      )}&cx=${encodeURIComponent(googleCseCx)}&q=${encodeURIComponent(primaryQuery)}`;
      const res = await fetch(url);
      if (res.ok) {
        const data = await res.json();
        for (const r of data.items || []) {
          if (r.link) collected.push({ title: r.title || '', url: r.link, snippet: r.snippet || '' });
        }
      }
    }
  } catch (error) {
    logger.warn('External web search failed', { error: error.message });
    return {
      configured: true,
      results: [],
      limitation: `External search encountered an error: ${error.message}`,
    };
  }

  return {
    configured: true,
    results: collected,
    limitation: collected.length === 0 ? 'No official source results matched the search query.' : null,
  };
};

/**
 * Discovers an authoritative reference document from the Trusted Registry or
 * (only when explicitly consented by user) an authorized official web portal.
 */
export const discoverOfficialSource = async (
  document,
  { allowExternalSearch = false, isEvaluation = false } = {}
) => {
  const meta = document.extractedMetadata || {};
  const queries = generateSearchQueries(document);
  const claimedPublisher = meta.claimedPublisher || '';
  const claimedTitle = meta.title || document.originalName?.replace(/\.[^.]+$/, '') || '';
  const normTitle = normalizeString(claimedTitle);
  const normPublisher = normalizeString(claimedPublisher);

  // 1. Exact SHA-256 lookup in Trusted Reference Registry
  const registryScope = isEvaluation ? { isEvaluation: true } : { isEvaluation: { $ne: true } };
  const exactHashMatch = await TrustedReference.findOne({
    ...registryScope,
    sha256Fingerprint: document.sha256Fingerprint,
  }).lean();

  if (exactHashMatch) {
    const reliability = evaluateSourceReliability(exactHashMatch.officialSourceUrl);
    return {
      matchedReference: exactHashMatch,
      sourceVerification: {
        status: 'authenticated_registry',
        officialSourceUrl: exactHashMatch.officialSourceUrl,
        publisherVerified: true,
        claimedPublisher: claimedPublisher || exactHashMatch.publisher,
        verifiedPublisher: exactHashMatch.publisher,
        sourceReliability: reliability.tier,
        searchQueriesUsed: queries,
        externalSearchPermitted: allowExternalSearch,
        verificationDate: new Date(),
        limitation: null,
        matchedReferenceId: exactHashMatch._id,
        matchedReferenceTitle: exactHashMatch.title,
        matchedReferenceVersion: exactHashMatch.version,
        matchedReferencePubDate: exactHashMatch.publicationDate,
        authenticationMethod: exactHashMatch.authenticationMethod,
      },
    };
  }

  // 2. Fuzzy title / documentCode match in Trusted Reference Registry
  const candidates = await TrustedReference.find(registryScope).lean();
  let bestCandidate = null;
  let bestScore = 0;

  for (const ref of candidates) {
    let score = tokenOverlapScore(claimedTitle, ref.title);
    if (meta.documentCode && ref.documentCode && normalizeString(meta.documentCode) === normalizeString(ref.documentCode)) {
      score = Math.max(score, 0.92);
    }
    if (normTitle && ref.normalizedTitle === normTitle) {
      score = 1;
    }
    if (score > bestScore) {
      bestScore = score;
      bestCandidate = ref;
    }
  }

  if (bestCandidate && bestScore >= 0.45) {
    const publisherOverlap =
      !normPublisher ||
      normalizeString(bestCandidate.publisher).includes(normPublisher) ||
      normPublisher.includes(normalizeString(bestCandidate.publisher)) ||
      tokenOverlapScore(claimedPublisher, bestCandidate.publisher) >= 0.4;

    const reliability = evaluateSourceReliability(bestCandidate.officialSourceUrl);

    return {
      matchedReference: bestCandidate,
      sourceVerification: {
        status: publisherOverlap ? 'authenticated_registry' : 'publisher_mismatch',
        officialSourceUrl: bestCandidate.officialSourceUrl,
        publisherVerified: publisherOverlap,
        claimedPublisher,
        verifiedPublisher: bestCandidate.publisher,
        sourceReliability: reliability.tier,
        searchQueriesUsed: queries,
        externalSearchPermitted: allowExternalSearch,
        verificationDate: new Date(),
        limitation: publisherOverlap
          ? null
          : `Claimed publisher "${claimedPublisher}" does not match authenticated registry publisher "${bestCandidate.publisher}".`,
        matchedReferenceId: bestCandidate._id,
        matchedReferenceTitle: bestCandidate.title,
        matchedReferenceVersion: bestCandidate.version,
        matchedReferencePubDate: bestCandidate.publicationDate,
        authenticationMethod: bestCandidate.authenticationMethod,
      },
    };
  }

  // 3. Privacy-preserving external search only if user explicitly consented
  if (!allowExternalSearch) {
    return {
      matchedReference: null,
      sourceVerification: {
        status: 'unavailable',
        officialSourceUrl: null,
        publisherVerified: false,
        claimedPublisher,
        verifiedPublisher: '',
        sourceReliability: 'unknown',
        searchQueriesUsed: queries,
        externalSearchPermitted: false,
        verificationDate: new Date(),
        limitation:
          'No matching reference was found in the Trusted Reference Registry, and external web source discovery was not authorized for this upload.',
        matchedReferenceId: null,
        matchedReferenceTitle: null,
        matchedReferenceVersion: null,
        matchedReferencePubDate: null,
        authenticationMethod: null,
      },
    };
  }

  const webSearch = await searchConfiguredWebProvider(queries);
  const officialHits = webSearch.results
    .map((hit) => ({
      ...hit,
      reliability: evaluateSourceReliability(hit.url),
    }))
    .filter((hit) => hit.reliability.reliable);

  for (const hit of officialHits) {
    if (!hit.url.toLowerCase().includes('.pdf')) continue;
    try {
      const downloaded = await safeFetchExternal(hit.url, { maxBytes: 15 * 1024 * 1024 });
      if (!downloaded.contentType.toLowerCase().includes('pdf') && !downloaded.buffer.subarray(0, 8).toString('latin1').includes('%PDF-')) {
        continue;
      }
      const extractedRef = await inspectAndExtractDocument({
        buffer: downloaded.buffer,
        originalName: hit.title ? `${hit.title}.pdf` : 'official-reference.pdf',
      });

      const savedRef = await TrustedReference.create({
        title: extractedRef.extractedMetadata?.title || hit.title || claimedTitle,
        normalizedTitle: normalizeString(extractedRef.extractedMetadata?.title || hit.title || claimedTitle),
        publisher: extractedRef.extractedMetadata?.claimedPublisher || hit.reliability.hostname,
        normalizedPublisher: normalizeString(
          extractedRef.extractedMetadata?.claimedPublisher || hit.reliability.hostname
        ),
        officialSourceUrl: downloaded.finalUrl,
        sha256Fingerprint: extractedRef.sha256Fingerprint,
        version: extractedRef.extractedMetadata?.version || '1.0',
        documentCode: extractedRef.extractedMetadata?.documentCode || '',
        publicationDate: extractedRef.extractedMetadata?.publicationDate || '',
        verificationDate: new Date(),
        authenticationMethod: 'official_portal_retrieval',
        extractedText: extractedRef.text,
        pages: extractedRef.pages.map((p) => ({ pageNumber: p.pageNumber, text: p.text })),
        isEvaluation,
      });

      return {
        matchedReference: savedRef.toObject(),
        sourceVerification: {
          status: 'authenticated_official_web',
          officialSourceUrl: savedRef.officialSourceUrl,
          publisherVerified: true,
          claimedPublisher,
          verifiedPublisher: savedRef.publisher,
          sourceReliability: hit.reliability.tier,
          searchQueriesUsed: queries,
          externalSearchPermitted: true,
          verificationDate: new Date(),
          limitation: null,
          matchedReferenceId: savedRef._id,
          matchedReferenceTitle: savedRef.title,
          matchedReferenceVersion: savedRef.version,
          matchedReferencePubDate: savedRef.publicationDate,
          authenticationMethod: 'official_portal_retrieval',
        },
      };
    } catch (err) {
      logger.warn('Failed to fetch candidate official PDF', { url: hit.url, error: err.message });
    }
  }

  return {
    matchedReference: null,
    sourceVerification: {
      status: 'unavailable',
      officialSourceUrl: officialHits[0]?.url || null,
      publisherVerified: false,
      claimedPublisher,
      verifiedPublisher: officialHits[0]?.reliability?.hostname || '',
      sourceReliability: officialHits[0]?.reliability?.tier || 'unknown',
      searchQueriesUsed: queries,
      externalSearchPermitted: true,
      verificationDate: new Date(),
      limitation:
        webSearch.limitation ||
        'Could not retrieve an authenticated original PDF from an official publisher portal.',
      matchedReferenceId: null,
      matchedReferenceTitle: null,
      matchedReferenceVersion: null,
      matchedReferencePubDate: null,
      authenticationMethod: null,
    },
  };
};
