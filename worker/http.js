export const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Api-Key',
  'Access-Control-Max-Age': '86400',
};

export function json(data, status = 200, extraHeaders = {}) {
  return new Response(JSON.stringify(data, null, 2), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store',
      ...CORS_HEADERS,
      ...extraHeaders,
    },
  });
}

export function fail(message, status = 400, extraHeaders = {}) {
  return json({ code: status, message }, status, extraHeaders);
}

export function sseHeaders() {
  return {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
    ...CORS_HEADERS,
  };
}

export function preflight() {
  return new Response(null, { status: 204, headers: CORS_HEADERS });
}

export async function readJson(request) {
  try {
    return await request.json();
  } catch {
    return null;
  }
}

export function getClientIp(request) {
  return request.headers.get('CF-Connecting-IP') || 'unknown';
}

/* ---------------- 后台会话 token ---------------- */

function b64urlEncode(bytes) {
  let binary = '';
  const view = new Uint8Array(bytes);
  for (let i = 0; i < view.length; i += 1) {
    binary += String.fromCharCode(view[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function b64urlDecode(value) {
  const normalized = value.replace(/-/g, '+').replace(/_/g, '/');
  const padded = normalized + '='.repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function adminSecret(env) {
  return env.ADMIN_SECRET || env.ADMIN_PASSWORD || '';
}

export function appSecret(env) {
  return env.ADMIN_SECRET || env.ADMIN_PASSWORD || '';
}

async function hmac(secret, text) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign']
  );
  const sig = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(text));
  return new Uint8Array(sig);
}

export function adminEnabled(env) {
  return Boolean(env.ADMIN_PASSWORD);
}

export async function signToken(secret, claims = {}, ttlMs = 12 * 60 * 60 * 1000) {
  if (!secret) throw new Error('缺少签名密钥');
  const payload = { ...claims, iat: Date.now(), exp: Date.now() + ttlMs };
  const data = b64urlEncode(new TextEncoder().encode(JSON.stringify(payload)));
  const sig = await hmac(secret, data);
  return `${data}.${b64urlEncode(sig)}`;
}

export async function verifyToken(token, secret) {
  if (!secret || typeof token !== 'string') return null;
  const [data, sig] = token.split('.');
  if (!data || !sig) return null;

  try {
    const expected = await hmac(secret, data);
    const provided = b64urlDecode(sig);
    if (expected.length !== provided.length) return null;
    let diff = 0;
    for (let i = 0; i < expected.length; i += 1) {
      diff |= expected[i] ^ provided[i];
    }
    if (diff !== 0) return null;

    const payload = JSON.parse(new TextDecoder().decode(b64urlDecode(data)));
    if (!payload || typeof payload.exp !== 'number' || payload.exp < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

export function bearerToken(request) {
  const auth = request.headers.get('Authorization') || '';
  if (!auth.toLowerCase().startsWith('bearer ')) return '';
  return auth.slice(7).trim();
}

export async function signAdminToken(env, ttlMs = 12 * 60 * 60 * 1000) {
  return signToken(adminSecret(env), { v: 1, typ: 'admin' }, ttlMs);
}

export async function verifyAdminToken(request, env) {
  if (!adminEnabled(env) || !adminSecret(env)) return null;
  const payload = await verifyToken(bearerToken(request), adminSecret(env));
  if (!payload || (payload.typ && payload.typ !== 'admin')) return null;
  return payload;
}

export async function requireAdmin(request, env) {
  const payload = await verifyAdminToken(request, env);
  if (!payload) return fail('未登录或会话已过期', 401);
  return null;
}
