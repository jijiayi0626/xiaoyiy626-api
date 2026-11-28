/**
 * xiaoyiy626 API — Cloudflare Worker 入口
 *
 * /api/* 由 Worker 处理；其余请求交给 Static Assets（Vue SPA）。
 *
 * 公开接口：
 *   GET  /api/version
 *   GET  /api/hitokoto              随机一言（自定义库 + 远程）
 *   GET  /api/hitokoto/stats        自定义一言统计
 *   GET  /api/timeline/providers    可用图源
 *   GET  /api/images/:mode          自定义图库（random / today / cate）
 *   GET  /api/ai/models             当前 AI 运行模式与模型
 *   POST /api/ai/chat               统一对话（SSE）
 *   POST /api/ai/chat/completions   OpenAI 兼容
 *
 * 后台接口：
 *   POST /api/admin/login
 *   /api/admin/*                    需要 Bearer token
 */

import { fail, json, preflight, requireAdmin } from './worker/http.js';
import {
  adminQuoteBulk,
  adminQuoteCreate,
  adminQuoteDelete,
  adminQuoteList,
  adminQuoteUpdate,
  handleHitokoto,
  handleHitokotoStats,
} from './worker/hitokoto.js';
import {
  adminImageBulk,
  adminImageCreate,
  adminImageDelete,
  adminImageList,
  adminProviderList,
  adminProviderSave,
  handleCustomImages,
  handleTimelineProviders,
} from './worker/gallery.js';
import {
  adminEndpointCreate,
  adminEndpointDelete,
  adminEndpointList,
  adminEndpointTest,
  adminEndpointUpdate,
  adminTestAll,
  getAiRuntime,
  handleAiChat,
  handleAiModels,
  handleOpenAiCompatible,
  runScheduledHealthCheck,
} from './worker/ai.js';
import {
  handleAdminLogin,
  handleAdminOverview,
  handleAdminSettingsGet,
  handleAdminSettingsSave,
} from './worker/admin.js';

function methodNotAllowed() {
  return fail('请求方法不支持', 405);
}

async function handleApi(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname;
  const method = request.method;

  if (method === 'OPTIONS') return preflight();

  /* ---------------- 公开接口 ---------------- */

  if (path === '/api/version' || path === '/api/health') {
    const runtime = await getAiRuntime(env);
    return json({
      code: 200,
      data: {
        name: 'xiaoyiy626-api',
        version: env.APP_VERSION || '0.0.0.1',
        runtime: 'cloudflare-workers',
        features: ['hitokoto', 'ai-relay', 'cloudmail', 'timeline', 'link-check', 'admin'],
        admin: Boolean(env.ADMIN_PASSWORD),
        storage: Boolean(env.CONFIG),
        aiMode: runtime.mode,
      },
    });
  }

  if (path === '/api/hitokoto') {
    if (method !== 'GET') return methodNotAllowed();
    return handleHitokoto(request, env);
  }

  if (path === '/api/hitokoto/stats') {
    if (method !== 'GET') return methodNotAllowed();
    return handleHitokotoStats(request, env);
  }

  if (path === '/api/timeline/providers') {
    if (method !== 'GET') return methodNotAllowed();
    return handleTimelineProviders(request, env);
  }

  const imageMatch = path.match(/^\/api\/images\/(random|today|cate)(?:\/([^/]+))?$/);
  if (imageMatch) {
    if (method !== 'GET') return methodNotAllowed();
    return handleCustomImages(request, env, imageMatch[1], imageMatch[2] || 'v2');
  }

  if (path === '/api/ai/models') {
    if (method !== 'GET') return methodNotAllowed();
    return handleAiModels(request, env, ctx);
  }

  if (path === '/api/ai/chat') {
    if (method !== 'POST') return methodNotAllowed();
    return handleAiChat(request, env, ctx);
  }

  if (path === '/api/ai/chat/completions') {
    if (method !== 'POST') return methodNotAllowed();
    return handleOpenAiCompatible(request, env, ctx);
  }

  /* ---------------- 后台接口 ---------------- */

  if (path === '/api/admin/login') {
    if (method !== 'POST') return methodNotAllowed();
    return handleAdminLogin(request, env);
  }

  if (path.startsWith('/api/admin/')) {
    const denied = await requireAdmin(request, env);
    if (denied) return denied;

    if (path === '/api/admin/overview') {
      if (method !== 'GET') return methodNotAllowed();
      return handleAdminOverview(request, env);
    }

    if (path === '/api/admin/settings') {
      if (method === 'GET') return handleAdminSettingsGet(request, env);
      if (method === 'PUT') return handleAdminSettingsSave(request, env);
      return methodNotAllowed();
    }

    if (path === '/api/admin/hitokoto') {
      if (method === 'GET') return adminQuoteList(request, env);
      if (method === 'POST') return adminQuoteCreate(request, env);
      return methodNotAllowed();
    }

    if (path === '/api/admin/hitokoto/bulk') {
      if (method !== 'POST') return methodNotAllowed();
      return adminQuoteBulk(request, env);
    }

    const quoteMatch = path.match(/^\/api\/admin\/hitokoto\/([^/]+)$/);
    if (quoteMatch) {
      const id = decodeURIComponent(quoteMatch[1]);
      if (method === 'PUT') return adminQuoteUpdate(request, env, id);
      if (method === 'DELETE') return adminQuoteDelete(request, env, id);
      return methodNotAllowed();
    }

    if (path === '/api/admin/timeline/providers') {
      if (method === 'GET') return adminProviderList(request, env);
      if (method === 'PUT') return adminProviderSave(request, env);
      return methodNotAllowed();
    }

    if (path === '/api/admin/gallery/images') {
      if (method === 'GET') return adminImageList(request, env);
      if (method === 'POST') return adminImageCreate(request, env);
      return methodNotAllowed();
    }

    if (path === '/api/admin/gallery/images/bulk') {
      if (method !== 'POST') return methodNotAllowed();
      return adminImageBulk(request, env);
    }

    const imageDeleteMatch = path.match(/^\/api\/admin\/gallery\/images\/([^/]+)$/);
    if (imageDeleteMatch) {
      if (method !== 'DELETE') return methodNotAllowed();
      return adminImageDelete(request, env, decodeURIComponent(imageDeleteMatch[1]));
    }

    if (path === '/api/admin/ai/endpoints') {
      if (method === 'GET') return adminEndpointList(request, env);
      if (method === 'POST') return adminEndpointCreate(request, env);
      return methodNotAllowed();
    }

    if (path === '/api/admin/ai/test-all') {
      if (method !== 'POST') return methodNotAllowed();
      return adminTestAll(request, env);
    }

    const endpointTestMatch = path.match(/^\/api\/admin\/ai\/endpoints\/([^/]+)\/test$/);
    if (endpointTestMatch) {
      if (method !== 'POST') return methodNotAllowed();
      return adminEndpointTest(request, env, decodeURIComponent(endpointTestMatch[1]));
    }

    const endpointMatch = path.match(/^\/api\/admin\/ai\/endpoints\/([^/]+)$/);
    if (endpointMatch) {
      const id = decodeURIComponent(endpointMatch[1]);
      if (method === 'PUT') return adminEndpointUpdate(request, env, id);
      if (method === 'DELETE') return adminEndpointDelete(request, env, id);
      return methodNotAllowed();
    }
  }

  return fail('接口不存在', 404);
}

export default {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        return await handleApi(request, env, ctx);
      } catch (err) {
        console.error('API error:', err);
        return fail(`服务器内部错误：${err.message}`, 500);
      }
    }
    return env.ASSETS.fetch(request);
  },

  async scheduled(event, env, ctx) {
    ctx.waitUntil(runScheduledHealthCheck(env));
  },
};
