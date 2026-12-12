export const KEY = {
  settings: 'settings',
  quotes: 'hitokoto_quotes',
  providers: 'timeline_providers',
  images: 'custom_images',
  endpoints: 'ai_endpoints',
  aiStatus: 'ai_status',
  aiRoundRobin: 'ai_rr',
  users: 'users',
  apiKeys: 'api_keys',
  codes: 'redeem_codes',
  upstream: 'upstream_config',
};

/* ---------------- 商业套餐 ---------------- */

export const PLANS = {
  free: {
    id: 'free',
    name: '免费版',
    price: 0,
    period: '永久',
    dayLimit: 100,
    minuteLimit: 5,
    keyLimit: 2,
    features: ['每日 100 次调用', '每分钟 5 次', '2 个 API Key', '随机 / 今日 / 分类 / 配对'],
  },
  basic: {
    id: 'basic',
    name: '基础版',
    price: 19,
    period: '每月',
    dayLimit: 3000,
    minuteLimit: 60,
    keyLimit: 5,
    features: ['每日 3,000 次调用', '每分钟 60 次', '5 个 API Key', '4K 原图直链', '商用授权标注'],
  },
  pro: {
    id: 'pro',
    name: '专业版',
    price: 59,
    period: '每月',
    dayLimit: 20000,
    minuteLimit: 240,
    keyLimit: 10,
    features: ['每日 20,000 次调用', '每分钟 240 次', '10 个 API Key', '优先更新图库', '专属客服支持'],
  },
};

export function getPlans() {
  return Object.values(PLANS);
}

export function planOf(id) {
  return PLANS[id] || PLANS.free;
}

export const DEFAULT_SETTINGS = {
  hitokotoMode: 'mix',
  customGalleryEnabled: true,
  aiStrategy: 'round-robin',
  aiDefaultModel: '',
};

export const DEFAULT_UPSTREAM = {
  enabled: false,
  baseUrl: '',
  apiKey: '',
  token: '',
  mode: 'fallback',
};

export const DEFAULT_PROVIDERS = [
  { id: 'timeline', name: '拾光', type: '官方', enabled: true },
  { id: 'glutton', name: '周度精选', type: '官方', enabled: true },
  { id: 'snake', name: '故纸堆', type: '聚合', enabled: true },
  { id: 'bing', name: '必应', type: '三方', enabled: true },
  { id: 'nasa', name: 'NASA', type: '三方', enabled: true },
  { id: 'unsplash', name: 'Unsplash', type: '三方', enabled: true },
  { id: 'wallhaven', name: 'wallhaven', type: '三方', enabled: true },
  { id: 'pixiv', name: 'pixiv', type: '三方', enabled: true },
  { id: 'one', name: 'ONE · 一个', type: '三方', enabled: true },
  { id: 'spotlight', name: 'Windows 聚焦', type: '三方', enabled: true },
  { id: 'dpm', name: '故宫博物院', type: '三方', enabled: true },
];

export const WORKERS_AI_MODELS = [
  { id: '@cf/meta/llama-4-scout-17b-16e-instruct', name: 'Llama 4 Scout 17B' },
  { id: '@cf/meta/llama-3.3-70b-instruct-fp8-fast', name: 'Llama 3.3 70B' },
  { id: '@cf/mistralai/mistral-small-3.1-24b-instruct', name: 'Mistral Small 3.1' },
];

export const DEFAULT_WORKERS_MODEL = '@cf/meta/llama-4-scout-17b-16e-instruct';

function hasKv(env) {
  return Boolean(env.CONFIG);
}

const CACHE = new Map();
const CACHE_TTL = {
  settings: 60_000,
  quotes: 60_000,
  providers: 60_000,
  images: 60_000,
  users: 30_000,
  apiKeys: 30_000,
  upstream: 30_000,
};

export function invalidateCache(key) {
  if (key) CACHE.delete(key);
}

async function getCachedJson(env, key, fallback, ttl) {
  const hit = CACHE.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  const value = await getJson(env, key, fallback);
  CACHE.set(key, { value, expires: Date.now() + ttl });
  return value;
}

export async function getJson(env, key, fallback) {
  if (!hasKv(env)) return fallback;
  try {
    const raw = await env.CONFIG.get(key);
    if (!raw) return fallback;
    return JSON.parse(raw);
  } catch {
    return fallback;
  }
}

export async function putJson(env, key, value) {
  if (!hasKv(env)) throw new Error('KV 未绑定，请在 wrangler.toml 中配置 CONFIG');
  await env.CONFIG.put(key, JSON.stringify(value));
}

export async function getSettings(env) {
  const stored = await getCachedJson(env, KEY.settings, {}, CACHE_TTL.settings);
  return { ...DEFAULT_SETTINGS, ...(stored || {}) };
}

export async function saveSettings(env, patch) {
  const current = await getSettings(env);
  const next = { ...current };
  if (patch.hitokotoMode && ['mix', 'custom', 'remote'].includes(patch.hitokotoMode)) {
    next.hitokotoMode = patch.hitokotoMode;
  }
  if (typeof patch.customGalleryEnabled === 'boolean') {
    next.customGalleryEnabled = patch.customGalleryEnabled;
  }
  if (patch.aiStrategy && ['round-robin', 'failover'].includes(patch.aiStrategy)) {
    next.aiStrategy = patch.aiStrategy;
  }
  if (typeof patch.aiDefaultModel === 'string') {
    next.aiDefaultModel = patch.aiDefaultModel.trim().slice(0, 120);
  }
  await putJson(env, KEY.settings, next);
  invalidateCache(KEY.settings);
  return next;
}

/* ---------------- 自定义一言 ---------------- */

function normalizeStringList(value, maxItems, maxLength) {
  const raw = Array.isArray(value)
    ? value
    : String(value || '')
        .split(/[,，、;；|\s]+/)
        .filter(Boolean);
  const seen = new Set();
  const list = [];
  for (const item of raw) {
    const text = String(item || '').trim().slice(0, maxLength);
    if (!text || seen.has(text)) continue;
    seen.add(text);
    list.push(text);
    if (list.length >= maxItems) break;
  }
  return list;
}

export function normalizeQuote(input = {}) {
  const text = String(input.text || input.hitokoto || '').trim();
  if (!text) throw new Error('句子内容不能为空');
  if (text.length > 500) throw new Error('句子内容不能超过 500 字');
  const type = String(input.type || 'e').trim().slice(0, 2) || 'e';
  return {
    id: input.id || crypto.randomUUID(),
    seq: Number(input.seq) || 0,
    legacy_id: String(input.legacy_id || '').trim().slice(0, 64),
    text,
    from: String(input.from || '').trim().slice(0, 100),
    from_who: String(input.from_who || input.fromWho || '').trim().slice(0, 100),
    dynasty: String(input.dynasty || '').trim().slice(0, 40),
    type,
    appreciation: String(input.appreciation || '').trim().slice(0, 3000),
    background: String(input.background || '').trim().slice(0, 3000),
    tags: normalizeStringList(input.tags, 8, 20),
    related: normalizeStringList(input.related, 8, 64),
    created_at: input.created_at || new Date().toISOString(),
  };
}

export async function getQuotes(env) {
  const list = await getCachedJson(env, KEY.quotes, [], CACHE_TTL.quotes);
  return Array.isArray(list) ? list : [];
}

export async function saveQuotes(env, list) {
  await putJson(env, KEY.quotes, list);
  invalidateCache(KEY.quotes);
}

/* ---------------- 图源与图库 ---------------- */

export async function getProviders(env) {
  const stored = await getCachedJson(env, KEY.providers, null, CACHE_TTL.providers);
  if (!Array.isArray(stored) || !stored.length) return DEFAULT_PROVIDERS.map((item) => ({ ...item }));
  return stored.map((item) => ({
    id: String(item.id || '').trim(),
    name: String(item.name || item.id || '').trim().slice(0, 40),
    type: String(item.type || '三方').trim().slice(0, 20),
    enabled: item.enabled !== false,
  })).filter((item) => item.id);
}

export async function saveProviders(env, providers) {
  if (!Array.isArray(providers)) throw new Error('providers 必须是数组');
  const next = providers.map((item) => ({
    id: String(item.id || '').trim().slice(0, 40),
    name: String(item.name || item.id || '').trim().slice(0, 40),
    type: String(item.type || '三方').trim().slice(0, 20),
    enabled: item.enabled !== false,
  })).filter((item) => item.id);
  await putJson(env, KEY.providers, next);
  invalidateCache(KEY.providers);
  return next;
}

export function normalizeImage(input = {}) {
  const url = String(input.url || '').trim();
  if (!/^https?:\/\//i.test(url)) throw new Error('图片地址必须以 http:// 或 https:// 开头');
  if (url.length > 2000) throw new Error('图片地址过长');
  const thumb = String(input.thumb || '').trim();
  return {
    id: input.id || crypto.randomUUID(),
    url,
    thumb: /^https?:\/\//i.test(thumb) ? thumb.slice(0, 2000) : '',
    title: String(input.title || '').trim().slice(0, 200),
    from: String(input.from || '').trim().slice(0, 100),
    category: String(input.category || '未分类').trim().slice(0, 40) || '未分类',
    tags: normalizeStringList(input.tags, 10, 20),
    author: String(input.author || '').trim().slice(0, 100),
    license: String(input.license || '').trim().slice(0, 200),
    resolution: String(input.resolution || '').trim().slice(0, 40),
    width: Number(input.width) || 0,
    height: Number(input.height) || 0,
    created_at: input.created_at || new Date().toISOString(),
  };
}

export async function getImages(env) {
  const list = await getCachedJson(env, KEY.images, [], CACHE_TTL.images);
  return Array.isArray(list) ? list : [];
}

export async function saveImages(env, list) {
  await putJson(env, KEY.images, list);
  invalidateCache(KEY.images);
}

/* ---------------- AI 通道 ---------------- */

export function normalizeEndpoint(input = {}) {
  const baseUrl = String(input.baseUrl || input.base_url || '').trim().replace(/\/+$/, '');
  if (!/^https?:\/\//i.test(baseUrl)) throw new Error('Base URL 必须以 http:// 或 https:// 开头');
  const model = String(input.model || '').trim().slice(0, 120);
  return {
    id: input.id || crypto.randomUUID(),
    name: String(input.name || 'OpenAI 通道').trim().slice(0, 60) || 'OpenAI 通道',
    baseUrl,
    apiKey: String(input.apiKey || input.api_key || '').trim(),
    model,
    enabled: input.enabled !== false,
    created_at: input.created_at || new Date().toISOString(),
  };
}

export async function getEndpoints(env) {
  const list = await getJson(env, KEY.endpoints, []);
  return (Array.isArray(list) ? list : []).map((item) => ({
    ...item,
    enabled: item.enabled !== false,
  }));
}

export async function saveEndpoints(env, list) {
  await putJson(env, KEY.endpoints, list);
}

export async function getAiStatus(env) {
  return (await getJson(env, KEY.aiStatus, {})) || {};
}

export async function saveAiStatus(env, status) {
  await putJson(env, KEY.aiStatus, status);
}

export async function setEndpointStatus(env, id, status) {
  const all = await getAiStatus(env);
  all[id] = status;
  await saveAiStatus(env, all);
}

export async function nextRoundRobin(env, length) {
  if (!length) return 0;
  const current = Number(await getJson(env, KEY.aiRoundRobin, 0)) || 0;
  const index = current % length;
  try {
    await putJson(env, KEY.aiRoundRobin, current + 1);
  } catch {
    /* 计数失败不影响请求 */
  }
  return index;
}

/* ---------------- 上游节点 ---------------- */

function normalizeUpstreamNode(input = {}, index = 0) {
  const baseUrl = String(input.baseUrl || '').trim().replace(/\/+$/, '');
  if (baseUrl && !/^https?:\/\//i.test(baseUrl)) {
    throw new Error('上游地址必须以 http:// 或 https:// 开头');
  }
  return {
    id: String(input.id || crypto.randomUUID()).trim().slice(0, 64),
    name: String(input.name || `节点 ${index + 1}`).trim().slice(0, 40),
    baseUrl,
    apiKey: String(input.apiKey || '').trim(),
    token: String(input.token || '').trim(),
    enabled: input.enabled !== false,
    priority: Math.max(1, Number(input.priority) || index + 1),
    note: String(input.note || '').trim().slice(0, 120),
    created_at: input.created_at || new Date().toISOString(),
  };
}

export async function getUpstreamConfig(env) {
  const stored = await getCachedJson(env, KEY.upstream, {}, CACHE_TTL.upstream);
  const mode = ['fallback', 'always'].includes(env.UPSTREAM_MODE)
    ? env.UPSTREAM_MODE
    : ['fallback', 'always'].includes(stored.mode)
      ? stored.mode
      : 'fallback';

  let nodes = (Array.isArray(stored.nodes) ? stored.nodes : [])
    .map((item, index) => normalizeUpstreamNode(item, index))
    .filter((item) => item.baseUrl);

  if (!nodes.length && stored.baseUrl) {
    nodes = [normalizeUpstreamNode({ ...stored, id: stored.id || 'legacy', name: stored.name || '默认节点' }, 0)];
  }

  const envBase = String(env.UPSTREAM_API_BASE || '').trim().replace(/\/+$/, '');
  if (envBase) {
    const envNode = normalizeUpstreamNode(
      {
        id: 'env',
        name: '环境变量节点',
        baseUrl: envBase,
        apiKey: env.UPSTREAM_API_KEY,
        token: env.UPSTREAM_TOKEN,
        priority: 0,
        enabled: true,
      },
      0
    );
    nodes = [envNode, ...nodes.filter((item) => item.id !== 'env')];
  }

  const enabled = typeof stored.enabled === 'boolean' ? stored.enabled : Boolean(nodes.length);
  return {
    enabled: enabled && Boolean(nodes.length),
    mode,
    nodes,
  };
}

export async function saveUpstreamConfig(env, patch = {}) {
  const current = await getUpstreamConfig(env);
  const next = {
    enabled: current.enabled,
    mode: current.mode,
    nodes: current.nodes.map((item) => ({ ...item })),
  };

  if (typeof patch.enabled === 'boolean') next.enabled = patch.enabled;
  if (['fallback', 'always'].includes(patch.mode)) next.mode = patch.mode;

  if (Array.isArray(patch.nodes)) {
    const existing = new Map(current.nodes.map((item) => [item.id, item]));
    next.nodes = patch.nodes
      .slice(0, 12)
      .map((item, index) => {
        const prev = existing.get(String(item.id || ''));
        const node = normalizeUpstreamNode(item, index);
        if (!node.apiKey && prev?.apiKey && !item.clearApiKey) node.apiKey = prev.apiKey;
        if (!node.token && prev?.token && !item.clearToken) node.token = prev.token;
        if (item.clearApiKey) node.apiKey = '';
        if (item.clearToken) node.token = '';
        return node;
      })
      .filter((item) => item.baseUrl);
  }

  if (typeof patch.baseUrl === 'string') {
    if (!next.nodes.length) next.nodes = [normalizeUpstreamNode({}, 0)];
    next.nodes[0].baseUrl = patch.baseUrl.trim().replace(/\/+$/, '');
  }
  if (patch.clearApiKey) next.nodes[0] && (next.nodes[0].apiKey = '');
  else if (typeof patch.apiKey === 'string' && patch.apiKey.trim() && next.nodes[0]) {
    next.nodes[0].apiKey = patch.apiKey.trim();
  }
  if (patch.clearToken) next.nodes[0] && (next.nodes[0].token = '');
  else if (typeof patch.token === 'string' && patch.token.trim() && next.nodes[0]) {
    next.nodes[0].token = patch.token.trim();
  }

  if (next.nodes.some((item) => item.baseUrl && !/^https?:\/\//i.test(item.baseUrl))) {
    throw new Error('上游地址必须以 http:// 或 https:// 开头');
  }
  if (typeof patch.enabled !== 'boolean') next.enabled = Boolean(next.nodes.length);

  await putJson(env, KEY.upstream, next);
  invalidateCache(KEY.upstream);
  return next;
}

/* ---------------- 用户与 API Key ---------------- */

export async function getUsers(env) {
  const list = await getCachedJson(env, KEY.users, [], CACHE_TTL.users);
  return Array.isArray(list) ? list : [];
}

export async function saveUsers(env, list) {
  await putJson(env, KEY.users, list);
  invalidateCache(KEY.users);
}

export function publicUser(user) {
  return {
    id: user.id,
    username: user.username,
    email: user.email,
    plan: user.plan || 'free',
    planExpiresAt: user.planExpiresAt || null,
    status: user.status || 'active',
    createdAt: user.createdAt,
    lastLoginAt: user.lastLoginAt || null,
  };
}

export function effectivePlanId(user) {
  const stored = user?.plan && PLANS[user.plan] ? user.plan : 'free';
  if (stored === 'free') return 'free';
  if (user.planExpiresAt && new Date(user.planExpiresAt).getTime() <= Date.now()) return 'free';
  return stored;
}

export async function getApiKeys(env) {
  const list = await getCachedJson(env, KEY.apiKeys, [], CACHE_TTL.apiKeys);
  return Array.isArray(list) ? list : [];
}

export async function saveApiKeys(env, list) {
  await putJson(env, KEY.apiKeys, list);
  invalidateCache(KEY.apiKeys);
}

export function publicApiKey(record) {
  return {
    id: record.id,
    userId: record.userId,
    name: record.name,
    prefix: record.prefix,
    createdAt: record.createdAt,
    revoked: Boolean(record.revoked),
    revokedAt: record.revokedAt || null,
  };
}

export async function getRedeemCodes(env) {
  const list = await getJson(env, KEY.codes, []);
  return Array.isArray(list) ? list : [];
}

export async function saveRedeemCodes(env, list) {
  await putJson(env, KEY.codes, list);
}
