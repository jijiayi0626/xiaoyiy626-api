import {
  adminEnabled,
  fail,
  json,
  readJson,
  signAdminToken,
} from './http.js';
import {
  getAiStatus,
  getApiKeys,
  getEndpoints,
  getImages,
  getProviders,
  getQuotes,
  getRedeemCodes,
  getSettings,
  getUpstreamConfig,
  getUsers,
  saveSettings,
  saveUpstreamConfig,
} from './store.js';
import { getAiRuntime } from './ai.js';
import { getGlobalUsage } from './usage.js';

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export async function handleAdminLogin(request, env) {
  if (!adminEnabled(env)) {
    return fail('后台未启用：请先设置 ADMIN_PASSWORD secret', 503);
  }

  const body = await readJson(request);
  if (!body || typeof body.password !== 'string') {
    return fail('请输入后台密码', 400);
  }

  if (!safeEqual(body.password, env.ADMIN_PASSWORD)) {
    return fail('密码错误', 401);
  }

  const token = await signAdminToken(env);
  return json({ code: 200, data: { token, expiresIn: 43200 } });
}

export async function handleAdminOverview(request, env) {
  const [quotes, images, providers, settings, runtime, statuses, users, keys, codes] =
    await Promise.all([
      getQuotes(env),
      getImages(env),
      getProviders(env),
      getSettings(env),
      getAiRuntime(env),
      getAiStatus(env),
      getUsers(env),
      getApiKeys(env),
      getRedeemCodes(env),
    ]);
  const endpoints = await getEndpoints(env);
  const activeKeys = keys.filter((item) => !item.revoked);
  const usage = await getGlobalUsage(env);
  const counts = usage.endpoints || {};
  const n = (name) => Number(counts[name]) || 0;

  const kvReads =
    n('wallpaper') * 3 +
    n('quote') * 1 +
    n('hitokoto') * 2 +
    n('images') * 1 +
    n('ai') * 2 +
    n('account') * 2 +
    n('admin') * 3 +
    n('other') * 1;
  const doRequests = (Number(usage.dayCount) || 0) + n('wallpaper');

  return json({
    code: 200,
    data: {
      version: env.APP_VERSION || '0.0.0.2',
      quotes: quotes.length,
      images: images.length,
      providers: providers.filter((item) => item.enabled).length,
      users: users.length,
      activeKeys: activeKeys.length,
      unusedCodes: codes.filter((item) => !item.used).length,
      settings,
      usage: {
        day: usage.day,
        requests: Number(usage.dayCount) || 0,
        minute: Number(usage.minuteCount) || 0,
        total: Number(usage.total) || 0,
        endpoints: counts,
        estimate: {
          workerRequests: Number(usage.dayCount) || 0,
          kvReads,
          doRequests,
        },
        free: {
          workerRequests: 100000,
          kvReads: 100000,
          doRequests: 100000,
        },
      },
      ai: {
        mode: runtime.mode,
        defaultModel: runtime.defaultModel,
        endpoints: endpoints.map((item) => ({
          id: item.id,
          name: item.name,
          model: item.model,
          enabled: item.enabled,
          status: statuses[item.id] || null,
        })),
      },
    },
  });
}

function maskSecret(value) {
  if (!value) return '';
  if (value.length <= 8) return '••••••';
  return `${value.slice(0, 3)}••••${value.slice(-3)}`;
}

function publicUpstream(config) {
  return {
    enabled: config.enabled,
    baseUrl: config.baseUrl,
    mode: config.mode,
    hasApiKey: Boolean(config.apiKey),
    hasToken: Boolean(config.token),
    apiKeyHint: maskSecret(config.apiKey),
    tokenHint: maskSecret(config.token),
  };
}

export async function handleAdminSettingsGet(request, env) {
  const settings = await getSettings(env);
  const upstream = await getUpstreamConfig(env);
  return json({ code: 200, data: { ...settings, upstream: publicUpstream(upstream) } });
}

export async function handleAdminSettingsSave(request, env) {
  const body = await readJson(request);
  if (!body) return fail('请求体必须是 JSON', 400);
  try {
    const settings = await saveSettings(env, body);
    if (body.upstream && typeof body.upstream === 'object') {
      const upstream = await saveUpstreamConfig(env, body.upstream);
      return json({ code: 200, data: { ...settings, upstream: publicUpstream(upstream) } });
    }
    return json({ code: 200, data: settings });
  } catch (err) {
    return fail(err.message, 400);
  }
}
