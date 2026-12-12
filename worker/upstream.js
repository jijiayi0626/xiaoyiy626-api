import { CORS_HEADERS } from './http.js';
import { getUpstreamConfig } from './store.js';

export async function proxyUpstream(request, env, path) {
  const config = await getUpstreamConfig(env);
  if (!config.enabled || !config.baseUrl) return null;

  const source = new URL(request.url);
  let target;
  try {
    target = new URL(`${config.baseUrl}${path}`);
  } catch {
    return null;
  }
  target.search = source.search;

  const headers = new Headers();
  headers.set('Accept', request.headers.get('Accept') || 'application/json');
  const contentType = request.headers.get('Content-Type');
  if (contentType) headers.set('Content-Type', contentType);
  if (config.apiKey) headers.set('X-Api-Key', config.apiKey);
  if (config.token) headers.set('X-Upstream-Token', config.token);

  const init = {
    method: request.method,
    headers,
    redirect: 'manual',
  };
  if (!['GET', 'HEAD'].includes(request.method)) {
    init.body = await request.arrayBuffer();
  }

  let response;
  try {
    response = await fetch(target.toString(), init);
  } catch (err) {
    console.error('Upstream request failed:', err);
    return null;
  }

  if (response.status >= 400) return null;

  const outHeaders = new Headers(CORS_HEADERS);
  outHeaders.set('Cache-Control', 'no-store');
  outHeaders.set('X-Upstream', '1');
  const ct = response.headers.get('Content-Type');
  if (ct) outHeaders.set('Content-Type', ct);
  const location = response.headers.get('Location');
  if (location) outHeaders.set('Location', location);

  return new Response(response.body, { status: response.status, headers: outHeaders });
}

export function withHeaders(response, extra = {}) {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(extra || {})) {
    if (value !== undefined && value !== null) headers.set(key, String(value));
  }
  return new Response(response.body, { status: response.status, headers });
}
