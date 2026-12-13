import crypto from 'node:crypto';
import type express from 'express';

const ALLOWED_YOUTUBE_FETCH_HOSTS = new Set([
  'www.youtube.com',
  'youtube.com',
  'm.youtube.com',
  'youtu.be',
  'www.youtube-nocookie.com',
]);

const GOOGLE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';

interface CertCacheEntry {
  certs: Record<string, string>;
  expiresAt: number;
}

let certCache: CertCacheEntry | null = null;

export function base64UrlToBuffer(input: string): Buffer {
  const padded = input.replace(/-/g, '+').replace(/_/g, '/');
  const padLen = (4 - (padded.length % 4)) % 4;
  return Buffer.from(padded + '='.repeat(padLen), 'base64');
}

export function isSafeYouTubeFetchUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl.trim());
    if (parsed.protocol !== 'https:') return false;
    if (parsed.username || parsed.password) return false;
    if (parsed.port && parsed.port !== '443') return false;
    return ALLOWED_YOUTUBE_FETCH_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

export async function readBoundedText(res: Response, maxBytes = 1_500_000): Promise<string> {
  if (!res.body) {
    return (await res.text()).slice(0, maxBytes);
  }
  const reader = res.body.getReader();
  const chunks: Uint8Array[] = [];
  let total = 0;

  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      total += value.byteLength;
      if (total > maxBytes) {
        const excess = total - maxBytes;
        chunks.push(value.subarray(0, Math.max(0, value.byteLength - excess)));
        try {
          await reader.cancel();
        } catch {
          // ignore stream cancel errors
        }
        break;
      }
      chunks.push(value);
    }
  }

  return Buffer.concat(chunks.map((c) => Buffer.from(c))).toString('utf8');
}

export function securityHeadersMiddleware(
  _req: express.Request,
  res: express.Response,
  next: express.NextFunction
) {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
  res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
  res.setHeader('Cross-Origin-Opener-Policy', 'same-origin-allow-popups');
  res.setHeader('X-DNS-Prefetch-Control', 'off');
  res.setHeader(
    'Content-Security-Policy',
    [
      "object-src 'none'",
      "base-uri 'self'",
      "form-action 'self'",
      "frame-src 'self' https://www.youtube.com https://www.youtube-nocookie.com https://*.firebaseapp.com https://accounts.google.com",
    ].join('; ')
  );
  next();
}

export function isSameOriginApiRequest(req: express.Request): boolean {
  const secFetchSite = req.get('sec-fetch-site');
  if (secFetchSite && secFetchSite.toLowerCase() === 'cross-site') {
    return false;
  }

  const origin = req.get('origin');
  if (!origin) {
    return true;
  }

  try {
    const originHost = new URL(origin).host.toLowerCase();
    const requestHosts = new Set<string>();
    const rawHost = req.get('host');
    const fwdHost = req.get('x-forwarded-host');
    if (rawHost) requestHosts.add(rawHost.toLowerCase());
    if (fwdHost) {
      for (const h of fwdHost.split(',')) {
        const clean = h.trim().toLowerCase();
        if (clean) requestHosts.add(clean);
      }
    }
    if (process.env.APP_URL) {
      try {
        requestHosts.add(new URL(process.env.APP_URL).host.toLowerCase());
      } catch {
        // ignore invalid APP_URL
      }
    }
    return requestHosts.has(originHost);
  } catch {
    return false;
  }
}

export function createSlidingRateLimiter(windowMs: number, maxRequests: number) {
  const buckets = new Map<string, { count: number; resetAt: number }>();

  return function checkLimit(clientKey: string, now = Date.now()): {
    allowed: boolean;
    remaining: number;
    retryAfterSec: number;
  } {
    if (buckets.size > 2000) {
      for (const [k, v] of buckets.entries()) {
        if (v.resetAt <= now) buckets.delete(k);
      }
    }

    const existing = buckets.get(clientKey);
    if (!existing || existing.resetAt <= now) {
      buckets.set(clientKey, { count: 1, resetAt: now + windowMs });
      return {
        allowed: true,
        remaining: Math.max(0, maxRequests - 1),
        retryAfterSec: Math.ceil(windowMs / 1000),
      };
    }

    if (existing.count >= maxRequests) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
      };
    }

    existing.count += 1;
    return {
      allowed: true,
      remaining: Math.max(0, maxRequests - existing.count),
      retryAfterSec: Math.max(1, Math.ceil((existing.resetAt - now) / 1000)),
    };
  };
}

async function fetchGooglePublicCerts(): Promise<Record<string, string>> {
  const now = Date.now();
  if (certCache && certCache.expiresAt > now) {
    return certCache.certs;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 4500);
  const res = await fetch(GOOGLE_CERTS_URL, { signal: controller.signal });
  clearTimeout(timeout);

  if (!res.ok) {
    throw new Error('Unable to retrieve Firebase public signing keys.');
  }

  const cacheHeader = res.headers.get('cache-control') || '';
  const maxAgeMatch = cacheHeader.match(/max-age=(\d+)/i);
  const maxAgeSec = maxAgeMatch ? Math.min(86400, Math.max(60, Number(maxAgeMatch[1]))) : 3600;
  const certs = (await res.json()) as Record<string, string>;

  certCache = {
    certs,
    expiresAt: now + maxAgeSec * 1000,
  };
  return certs;
}

export interface VerifiedTokenResult {
  authenticated: boolean;
  uid: string | null;
  emailVerified: boolean;
}

export async function verifyFirebaseBearerToken(
  authHeader: string | undefined,
  projectId: string,
  certsOverride?: Record<string, string>,
  nowSec = Math.floor(Date.now() / 1000)
): Promise<VerifiedTokenResult> {
  if (!authHeader) {
    return { authenticated: false, uid: null, emailVerified: false };
  }

  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match || !match[1]) {
    throw new Error('Malformed Authorization Bearer token.');
  }

  const token = match[1].trim();
  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Invalid JWT structure.');
  }

  const [headerB64, payloadB64, signatureB64] = parts;
  let header: { alg?: string; kid?: string };
  let payload: {
    aud?: string;
    iss?: string;
    sub?: string;
    exp?: number;
    iat?: number;
    auth_time?: number;
    email_verified?: boolean;
  };

  try {
    header = JSON.parse(base64UrlToBuffer(headerB64).toString('utf8'));
    payload = JSON.parse(base64UrlToBuffer(payloadB64).toString('utf8'));
  } catch {
    throw new Error('Unparseable token header or claims.');
  }

  if (header.alg !== 'RS256' || !header.kid || typeof header.kid !== 'string') {
    throw new Error('Unsupported token algorithm.');
  }

  if (payload.aud !== projectId) {
    throw new Error('Token audience mismatch.');
  }

  if (payload.iss !== `https://securetoken.google.com/${projectId}`) {
    throw new Error('Token issuer mismatch.');
  }

  if (!payload.sub || typeof payload.sub !== 'string' || payload.sub.length > 128) {
    throw new Error('Missing token subject.');
  }

  if (typeof payload.exp !== 'number' || payload.exp <= nowSec) {
    throw new Error('Session token has expired.');
  }

  if (typeof payload.iat !== 'number' || payload.iat > nowSec + 300) {
    throw new Error('Token issued-at timestamp is invalid.');
  }

  if (payload.email_verified !== true) {
    throw new Error('Verified email is required for authenticated API requests.');
  }

  const certs = certsOverride || (await fetchGooglePublicCerts());
  const pemCert = certs[header.kid];
  if (!pemCert) {
    throw new Error('Unknown token signing key identifier.');
  }

  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`);
  verifier.end();

  const signature = base64UrlToBuffer(signatureB64);
  if (!verifier.verify(pemCert, signature)) {
    throw new Error('Invalid cryptographic token signature.');
  }

  return {
    authenticated: true,
    uid: payload.sub,
    emailVerified: true,
  };
}
