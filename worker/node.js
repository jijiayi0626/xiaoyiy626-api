import { fail, json } from './http.js';
import {
  getApiKeys,
  getImages,
  getQuotes,
  getUpstreamConfig,
  getUsers,
} from './store.js';
import { estimateUsage, getGlobalUsage } from './usage.js';

export function nodeRole(env) {
  const role = String(env.NODE_ROLE || '').trim().toLowerCase();
  if (role === 'edge' || role === 'slave' || role === 'node') return 'edge';
  return 'master';
}

export async function handleNodeInfo(request, env) {
  return json({
    code: 200,
    data: {
      role: nodeRole(env),
      name: env.NODE_NAME || (nodeRole(env) === 'edge' ? '被控节点' : '主站'),
      master: env.MASTER_API_BASE || '',
      version: env.APP_VERSION || '',
    },
  });
}

export async function handleNodeStats(request, env) {
  const expected = String(env.UPSTREAM_BYPASS_TOKEN || '').trim();
  const presented = String(request.headers.get('X-Upstream-Token') || '').trim();
  if (!expected || presented !== expected) return fail('无权访问节点统计', 403);

  const [usage, quotes, images, users, keys, upstream] = await Promise.all([
    getGlobalUsage(env),
    getQuotes(env),
    getImages(env),
    getUsers(env),
    getApiKeys(env),
    getUpstreamConfig(env),
  ]);

  return json({
    code: 200,
    data: {
      role: nodeRole(env),
      name: env.NODE_NAME || (nodeRole(env) === 'edge' ? '被控节点' : '主站'),
      master: env.MASTER_API_BASE || '',
      version: env.APP_VERSION || '',
      usage,
      estimate: estimateUsage(usage),
      quotes: quotes.length,
      images: images.length,
      users: users.length,
      activeKeys: keys.filter((item) => !item.revoked).length,
      upstreamNodes: upstream.nodes.length,
      checked_at: new Date().toISOString(),
    },
  });
}
