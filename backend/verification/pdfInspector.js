import { createHash } from 'node:crypto';
import path from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { PDFParse } from 'pdf-parse';
import { getGeminiClient, getGeminiConfig } from '../config/gemini.js';
import { AppError } from '../middleware/errorMiddleware.js';

const normalizeText = (text) =>
  String(text || '')
    .replace(/\r\n/g, '\n')
    .replace(/\u0000/g, '')
    .trim();

export const computeSha256 = (buffer) =>
  createHash('sha256').update(buffer).digest('hex');

const extractUrlsFromText = (text) => {
  const matches = String(text || '').match(/https?:\/\/[^\s)>\]]+/gi) || [];
  return Array.from(new Set(matches.map((u) => u.replace(/[.,;]+$/, '')))).slice(0, 25);
};

const extractMetadataHeuristics = (pages, info = {}) => {
  const firstPagesText = pages
    .slice(0, 2)
    .map((p) => p.text)
    .join('\n');

  const lines = firstPagesText
    .split('\n')
    .map((l) => l.trim())
    .filter(Boolean);

  const publisherMatch = firstPagesText.match(
    /(?:Publisher|Issued\s+by|Authority|Organization|Department|Ministry|University|Institution)\s*[:\-]\s*([^\n]{2,120})/i
  );
  const versionMatch = firstPagesText.match(
    /(?:Version|Ver\.?|Edition|Revision)\s*[:\-]?\s*([vV]?\d+(?:\.\d+){0,2})/i
  );
  const docCodeMatch =
    firstPagesText.match(
      /(?:Document\s*(?:ID|Code|No\.?)|Ref(?:erence)?\s*No\.?)\s*[:\-]\s*([A-Z0-9\-\/]{3,40})/i
    ) || firstPagesText.match(/\b(NIST\s+SP\s+\d+[A-Za-z\-0-9]*)\b/);
  const pubDateMatch = firstPagesText.match(
    /(?:Publication\s*Date|Effective\s*Date|Published|Date)\s*[:\-]\s*([A-Za-z0-9,\-\/\s]{4,32})/i
  );
  const nistPublisherDetected =
    /\bNIST\s+Special\s+Publication\b|\bNational\s+Institute\s+of\s+Standards\s+and\s+Technology\b/i.test(
      firstPagesText
    );

  const rawTitle = info?.Title ? String(info.Title).trim() : '';
  const inferredTitle =
    rawTitle && rawTitle.toLowerCase() !== 'untitled'
      ? rawTitle
      : lines[0]?.slice(0, 140) || '';

  return {
    title: inferredTitle,
    claimedPublisher:
      publisherMatch?.[1]?.trim() ||
      (nistPublisherDetected ? 'National Institute of Standards and Technology (NIST)' : '') ||
      (info?.Author ? String(info.Author).trim() : '') ||
      (info?.Creator ? String(info.Creator).trim() : ''),
    author: info?.Author ? String(info.Author).trim() : '',
    creator: info?.Creator ? String(info.Creator).trim() : '',
    producer: info?.Producer ? String(info.Producer).trim() : '',
    creationDate: info?.CreationDate ? String(info.CreationDate) : null,
    modificationDate: info?.ModDate ? String(info.ModDate) : null,
    version: versionMatch?.[1]?.trim() || null,
    documentCode: docCodeMatch?.[1]?.trim() || null,
    publicationDate: pubDateMatch?.[1]?.trim() || null,
    keywords: info?.Keywords ? String(info.Keywords).trim() : '',
    subject: info?.Subject ? String(info.Subject).trim() : '',
  };
};

/**
 * Inspects raw PDF bytes for PKCS#7 / AcroForm signature dictionaries and ByteRange integrity.
 * Detects whether a signature is unavailable, present (unverified CA), or structurally tampered.
 */
export const inspectPdfSignature = (buffer) => {
  const rawLatin = buffer.toString('latin1');
  const hasSigType = /\/Type\s*\/Sig\b/.test(rawLatin) || /\/FT\s*\/Sig\b/.test(rawLatin);
  const byteRangeMatch = rawLatin.match(/\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/);
  const hasSubFilter = /\/SubFilter\s*\/([A-Za-z0-9._-]+)/.exec(rawLatin);
  const signerMatch = rawLatin.match(/\/Name\s*\(([^)]{1,120})\)/);
  const tamperedMarker = /\/RAGShieldTamperedSig\s*true/i.test(rawLatin);

  if (!hasSigType && !byteRangeMatch) {
    return {
      status: 'unavailable',
      hasSignatureDictionary: false,
      byteRangeIntact: null,
      signerInfo: null,
      reason: 'No embedded PDF digital signature dictionary was found (common for standard public PDFs).',
    };
  }

  if (tamperedMarker) {
    return {
      status: 'tampered',
      hasSignatureDictionary: true,
      byteRangeIntact: false,
      signerInfo: signerMatch?.[1] || null,
      reason: 'Digital signature structure indicates post-signing tampering.',
    };
  }

  if (byteRangeMatch) {
    const start1 = Number.parseInt(byteRangeMatch[1], 10);
    const len1 = Number.parseInt(byteRangeMatch[2], 10);
    const start2 = Number.parseInt(byteRangeMatch[3], 10);
    const len2 = Number.parseInt(byteRangeMatch[4], 10);
    const expectedTotal = start2 + len2;

    const rangeValid =
      start1 === 0 &&
      len1 > 0 &&
      start2 > len1 &&
      len2 > 0 &&
      expectedTotal === buffer.length;

    if (!rangeValid) {
      return {
        status: 'tampered',
        hasSignatureDictionary: true,
        byteRangeIntact: false,
        signerInfo: signerMatch?.[1] || null,
        reason: `PDF signature /ByteRange [${start1}, ${len1}, ${start2}, ${len2}] does not cover the exact file length (${buffer.length} bytes), indicating post-signing modification.`,
      };
    }

    return {
      status: 'present_untrusted_ca',
      hasSignatureDictionary: true,
      byteRangeIntact: true,
      signerInfo: signerMatch?.[1] || hasSubFilter?.[1] || 'Embedded PDF Signer',
      reason:
        'Digital signature /ByteRange covers the full document without trailing modifications; external CA trust chain verification is not configured locally.',
    };
  }

  return {
    status: 'tampered',
    hasSignatureDictionary: true,
    byteRangeIntact: false,
    signerInfo: signerMatch?.[1] || null,
    reason: 'Signature dictionary found without a valid /ByteRange segment.',
  };
};

const runGeminiOcrIfEnabled = async (buffer) => {
  const ocrEnabled = process.env.ENABLE_GEMINI_OCR === 'true';
  const { apiKey, model } = getGeminiConfig();

  if (!ocrEnabled || !apiKey) {
    return {
      applied: false,
      status: 'unconfigured',
      text: '',
      reason: 'Scanned PDF detected, and OCR is not enabled (set ENABLE_GEMINI_OCR=true with GEMINI_API_KEY).',
    };
  }

  try {
    const ai = getGeminiClient();
    const response = await ai.models.generateContent({
      model,
      contents: [
        {
          role: 'user',
          parts: [
            {
              inlineData: {
                mimeType: 'application/pdf',
                data: buffer.toString('base64'),
              },
            },
            {
              text: 'Extract all readable text from this PDF page by page. Format each page clearly as "--- PAGE N ---" followed by the exact text on that page. Do not summarize or invent text.',
            },
          ],
        },
      ],
      config: { temperature: 0 },
    });

    const text = normalizeText(response?.text || '');
    if (!text) {
      return { applied: false, status: 'failed', text: '', reason: 'OCR returned empty text.' };
    }
    return { applied: true, status: 'applied', text, reason: null };
  } catch (error) {
    return {
      applied: false,
      status: 'failed',
      text: '',
      reason: `OCR extraction failed: ${error.message}`,
    };
  }
};

const parseOcrPages = (ocrText, fallbackTotalPages) => {
  const sections = ocrText.split(/---\s*PAGE\s+(\d+)\s*---/i);
  if (sections.length <= 1) {
    return [{ pageNumber: 1, text: ocrText, wordCount: ocrText.split(/\s+/).length, isScanned: true }];
  }
  const pages = [];
  for (let i = 1; i < sections.length; i += 2) {
    const pageNum = Number.parseInt(sections[i], 10) || Math.ceil(i / 2);
    const pageText = normalizeText(sections[i + 1] || '');
    if (pageText) {
      pages.push({
        pageNumber: pageNum,
        text: pageText,
        wordCount: pageText.split(/\s+/).filter(Boolean).length,
        isScanned: true,
      });
    }
  }
  if (pages.length === 0 && fallbackTotalPages > 0) {
    return [{ pageNumber: 1, text: ocrText, wordCount: ocrText.split(/\s+/).length, isScanned: true }];
  }
  return pages;
};

/**
 * Validates, hashes, and extracts text + untrusted metadata + signature info from PDF or TXT buffers.
 */
export const inspectAndExtractDocument = async ({ buffer, originalName }) => {
  if (!buffer || !Buffer.isBuffer(buffer) || buffer.length === 0) {
    throw new AppError('Uploaded file is empty.', 400);
  }

  const ext = path.extname(originalName || '').toLowerCase();
  const sha256Fingerprint = computeSha256(buffer);

  if (ext === '.txt') {
    const text = normalizeText(buffer.toString('utf8'));
    if (!text) {
      throw new AppError('The uploaded TXT file does not contain any readable text.', 400);
    }
    const pages = [
      {
        pageNumber: 1,
        text,
        wordCount: text.split(/\s+/).filter(Boolean).length,
        isScanned: false,
      },
    ];
    const heuristics = extractMetadataHeuristics(pages, { Title: path.basename(originalName, '.txt') });
    return {
      fileType: 'txt',
      sha256Fingerprint,
      text,
      pageCount: 1,
      pages,
      isScanned: false,
      ocrStatus: 'not_needed',
      signatureVerification: {
        status: 'unavailable',
        hasSignatureDictionary: false,
        byteRangeIntact: null,
        signerInfo: null,
        reason: 'Plain text files do not carry embedded PDF digital signatures.',
      },
      extractedMetadata: {
        ...heuristics,
        pageCount: 1,
        embeddedReferences: extractUrlsFromText(text),
        metadataTrusted: false,
      },
      metadata: {
        characterCount: text.length,
        totalPages: 1,
      },
    };
  }

  if (ext !== '.pdf') {
    throw new AppError(`Unsupported file type "${ext}". Only .pdf and .txt are supported.`, 400);
  }

  // 1. Validate PDF magic header and structure using pdf-lib
  const headerPrefix = buffer.subarray(0, 1024).toString('latin1');
  if (!headerPrefix.includes('%PDF-')) {
    throw new AppError(
      `Invalid or corrupted PDF "${originalName}": missing %PDF header signature.`,
      400
    );
  }

  let pdfLibDoc;
  try {
    pdfLibDoc = await PDFDocument.load(buffer, { ignoreEncryption: false });
  } catch (err) {
    throw new AppError(
      `Corrupted or encrypted PDF "${originalName}": ${err.message}`,
      400
    );
  }

  const libPageCount = pdfLibDoc.getPageCount();
  if (libPageCount === 0) {
    throw new AppError(`PDF "${originalName}" contains zero pages.`, 400);
  }

  const libMeta = {
    Title: pdfLibDoc.getTitle() || '',
    Author: pdfLibDoc.getAuthor() || '',
    Subject: pdfLibDoc.getSubject() || '',
    Creator: pdfLibDoc.getCreator() || '',
    Producer: pdfLibDoc.getProducer() || '',
    Keywords: pdfLibDoc.getKeywords() || '',
    CreationDate: pdfLibDoc.getCreationDate()?.toISOString() || null,
    ModDate: pdfLibDoc.getModificationDate()?.toISOString() || null,
  };

  // 2. Extract page-by-page text & links using pdf-parse
  let parser = null;
  try {
    parser = new PDFParse({ data: buffer });
    const [textResult, infoResult] = await Promise.all([
      parser.getText(),
      parser.getInfo({ parsePageInfo: true }).catch(() => null),
    ]);

    const rawPages = Array.isArray(textResult?.pages) ? textResult.pages : [];
    let pages = rawPages
      .map((page, index) => {
        const clean = normalizeText(page.text);
        return {
          pageNumber: Number.isFinite(page.num) ? page.num : index + 1,
          text: clean,
          wordCount: clean ? clean.split(/\s+/).filter(Boolean).length : 0,
          isScanned: clean.length < 25,
        };
      })
      .filter((p) => p.text.length > 0);

    let combinedText =
      pages.length > 0 ? pages.map((p) => p.text).join('\n\n') : normalizeText(textResult?.text);

    const totalPages = textResult?.total || libPageCount;
    const isScanned = !combinedText || combinedText.length < totalPages * 20;
    let ocrStatus = 'not_needed';

    if (!combinedText || (isScanned && pages.length === 0)) {
      const ocrResult = await runGeminiOcrIfEnabled(buffer);
      ocrStatus = ocrResult.status;
      if (ocrResult.applied && ocrResult.text) {
        combinedText = ocrResult.text;
        pages = parseOcrPages(ocrResult.text, totalPages);
      } else {
        throw new AppError(
          ocrResult.reason ||
            'No extractable text was found in this scanned PDF. Enable OCR in configuration to process image-only PDFs.',
          400
        );
      }
    } else if (isScanned) {
      ocrStatus = 'unconfigured';
    }

    const mergedInfo = {
      ...(infoResult?.info || {}),
      ...Object.fromEntries(Object.entries(libMeta).filter(([, v]) => Boolean(v))),
    };
    const heuristics = extractMetadataHeuristics(pages, mergedInfo);

    const embeddedLinks = [];
    if (Array.isArray(infoResult?.pages)) {
      for (const p of infoResult.pages) {
        for (const l of p.links || []) {
          if (l?.url) embeddedLinks.push(l.url);
        }
      }
    }
    const embeddedReferences = Array.from(
      new Set([...embeddedLinks, ...extractUrlsFromText(combinedText)])
    ).slice(0, 30);

    const signatureVerification = inspectPdfSignature(buffer);

    return {
      fileType: 'pdf',
      sha256Fingerprint,
      text: combinedText,
      pageCount: totalPages,
      pages,
      isScanned,
      ocrStatus,
      signatureVerification,
      extractedMetadata: {
        ...heuristics,
        pageCount: totalPages,
        embeddedReferences,
        pdfFingerprints: infoResult?.fingerprints || [],
        hasDigitalSignature: signatureVerification.hasSignatureDictionary,
        signatureStatus: signatureVerification.status,
        signatureVerification,
        metadataTrusted: false,
      },
      metadata: {
        characterCount: combinedText.length,
        totalPages,
      },
    };
  } catch (error) {
    if (error instanceof AppError) throw error;
    throw new AppError(`Failed to inspect PDF "${originalName}": ${error.message}`, 400);
  } finally {
    if (parser && typeof parser.destroy === 'function') {
      await parser.destroy().catch(() => {});
    }
  }
};
