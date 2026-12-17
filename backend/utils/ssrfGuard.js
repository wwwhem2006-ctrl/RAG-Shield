import dns from 'node:dns/promises';
import net from 'node:net';
import { AppError } from '../middleware/errorMiddleware.js';

const BLOCKED_HOSTNAMES = new Set([
  'localhost',
  'localhost.localdomain',
  'ip6-localhost',
  'ip6-loopback',
  'metadata.google.internal',
  'metadata',
]);

const isPrivateIPv4 = (ip) => {
  const parts = ip.split('.').map((n) => Number.parseInt(n, 10));
  if (parts.length !== 4 || parts.some((n) => Number.isNaN(n) || n < 0 || n > 255)) {
    return true;
  }
  const [a, b] = parts;
  if (a === 0 || a === 10 || a === 127) return true;
  if (a === 169 && b === 254) return true; // Link-local / cloud metadata
  if (a === 172 && b >= 16 && b <= 31) return true;
  if (a === 192 && b === 168) return true;
  if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
  if (a >= 224) return true; // Multicast & reserved
  return false;
};

const isPrivateIPv6 = (ip) => {
  const normalized = ip.toLowerCase();
  if (normalized === '::1' || normalized === '::') return true;
  if (normalized.startsWith('fe80:') || normalized.startsWith('fc') || normalized.startsWith('fd')) {
    return true;
  }
  if (normalized.startsWith('::ffff:')) {
    const v4 = normalized.replace('::ffff:', '');
    if (net.isIPv4(v4)) return isPrivateIPv4(v4);
  }
  return false;
};

export const isBlockedIp = (ip) => {
  if (!ip) return true;
  if (net.isIPv4(ip)) return isPrivateIPv4(ip);
  if (net.isIPv6(ip)) return isPrivateIPv6(ip);
  return true;
};

/**
 * Validates an external URL against SSRF rules before any outbound fetch.
 */
export const validateSafeExternalUrl = async (rawUrl) => {
  let parsed;
  try {
    parsed = new URL(rawUrl);
  } catch {
    throw new AppError('Invalid external URL format.', 400);
  }

  if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
    throw new AppError('Only HTTP and HTTPS protocols are permitted for external retrieval.', 400);
  }

  const hostname = parsed.hostname.toLowerCase();
  if (!hostname || BLOCKED_HOSTNAMES.has(hostname) || hostname.endsWith('.local') || hostname.endsWith('.internal')) {
    throw new AppError('Access to internal or local hostnames is blocked.', 403);
  }

  if (net.isIP(hostname)) {
    if (isBlockedIp(hostname)) {
      throw new AppError('Access to private or loopback IP addresses is blocked.', 403);
    }
    return parsed.toString();
  }

  let resolved;
  try {
    resolved = await dns.lookup(hostname, { all: true });
  } catch {
    throw new AppError(`Could not resolve external hostname "${hostname}".`, 502);
  }

  if (!Array.isArray(resolved) || resolved.length === 0) {
    throw new AppError(`No DNS records found for "${hostname}".`, 502);
  }

  for (const record of resolved) {
    if (isBlockedIp(record.address)) {
      throw new AppError(`External hostname "${hostname}" resolved to a restricted IP range.`, 403);
    }
  }

  return parsed.toString();
};

/**
 * Performs an SSRF-protected fetch with strict redirect validation, timeout, and size cap.
 */
export const safeFetchExternal = async (
  rawUrl,
  { timeoutMs = 10000, maxBytes = 12 * 1024 * 1024, maxRedirects = 3, headers = {} } = {}
) => {
  let currentUrl = await validateSafeExternalUrl(rawUrl);

  for (let hop = 0; hop <= maxRedirects; hop += 1) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);

    try {
      const response = await fetch(currentUrl, {
        method: 'GET',
        redirect: 'manual',
        signal: controller.signal,
        headers: {
          'User-Agent': 'RAG-Shield-Verifier/1.0',
          ...headers,
        },
      });

      if (response.status >= 300 && response.status < 400) {
        const location = response.headers.get('location');
        if (!location) {
          throw new AppError('External server returned an incomplete redirect.', 502);
        }
        const nextUrl = new URL(location, currentUrl).toString();
        currentUrl = await validateSafeExternalUrl(nextUrl);
        continue;
      }

      if (!response.ok) {
        throw new AppError(`External source returned HTTP ${response.status}.`, 502);
      }

      const contentLength = Number.parseInt(response.headers.get('content-length') || '0', 10);
      if (contentLength > maxBytes) {
        throw new AppError('External reference exceeds maximum download size limit.', 413);
      }

      const arrayBuffer = await response.arrayBuffer();
      if (arrayBuffer.byteLength > maxBytes) {
        throw new AppError('External reference exceeded maximum download size limit.', 413);
      }

      return {
        finalUrl: currentUrl,
        contentType: response.headers.get('content-type') || '',
        buffer: Buffer.from(arrayBuffer),
      };
    } finally {
      clearTimeout(timer);
    }
  }

  throw new AppError('Exceeded maximum safe redirect hops while retrieving external source.', 502);
};
