import { CORS_HEADERS } from './http.js';
import { getUpstreamConfig } from './store.js';

function upstreamHeaders(request, node) {
  const headers = new Headers();
  headers.set('Accept', request.headers.get('Accept') || 'application/json');
  const contentType = request.headers.get('Content-Type');
  if (contentType) headers.set('Content-Type', contentType);
  if (node.apiKey) headers.set('X-Api-Key', node.apiKey);
  if (node.token) headers.set('X-Upstream-Token', node.token);
  return headers;
}

async function tryNode(request, node, path, body) {
  let target;
  try {
    target = new URL(`${node.baseUrl}${path}`);
  } catch {
    return null;
  }
  target.search = new URL(request.url).search;

  let response;
  try {
    response = await fetch(target.toString(), {
      method: request.method,
      headers: upstreamHeaders(request, node),
      body: ['GET', 'HEAD'].includes(request.method) ? undefined : body,
      redirect: 'manual',
      signal: AbortSignal.timeout(6000),
    });
  } catch (err) {
    console.error(`Upstream node ${node.name || node.id} failed:`, err);
    return null;
  }

  if (response.status >= 400) {
    if (response.body) await response.body.cancel().catch(() => {});
    return null;
  }

  const outHeaders = new Headers(CORS_HEADERS);
  outHeaders.set('Cache-Control', 'no-store');
  outHeaders.set('X-Upstream', '1');
  outHeaders.set('X-Upstream-Node', node.id);
  outHeaders.set('X-Upstream-Name', encodeURIComponent(node.name || ''));
  const ct = response.headers.get('Content-Type');
  if (ct) outHeaders.set('Content-Type', ct);
  const location = response.headers.get('Location');
  if (location) outHeaders.set('Location', location);

  return new Response(response.body, { status: response.status, headers: outHeaders });
}

export async function proxyUpstream(request, env, path) {
  const config = await getUpstreamConfig(env);
  if (!config.enabled || !config.nodes.length) return null;

  const nodes = config.nodes
    .filter((node) => node.enabled && node.baseUrl)
    .sort((a, b) => a.priority - b.priority);
  if (!nodes.length) return null;

  const body = ['GET', 'HEAD'].includes(request.method) ? undefined : await request.arrayBuffer();
  for (const node of nodes) {
    const response = await tryNode(request, node, path, body);
    if (response) return response;
  }
  return null;
}

export async function fetchNodeStats(node) {
  if (!node?.baseUrl) return { online: false, error: '未配置地址' };
  const headers = { Accept: 'application/json' };
  if (node.token) headers['X-Upstream-Token'] = node.token;
  try {
    const response = await fetch(`${node.baseUrl}/api/node/stats`, {
      headers,
      signal: AbortSignal.timeout(5000),
    });
    if (!response.ok) return { online: false, error: `HTTP ${response.status}` };
    const payload = await response.json();
    return { online: true, ...(payload.data || {}) };
  } catch (err) {
    return { online: false, error: err.message || '连接失败' };
  }
}

export function withHeaders(response, extra = {}) {
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(extra || {})) {
    if (value !== undefined && value !== null) headers.set(key, String(value));
  }
  return new Response(response.body, { status: response.status, headers });
}
