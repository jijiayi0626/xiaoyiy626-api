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
  adminQuoteResequence,
  adminQuoteUpdate,
  handleHitokoto,
  handleHitokotoStats,
  handleQuoteDetail,
  handleQuoteRandom,
} from './worker/hitokoto.js';
import {
  adminImageBulk,
  adminImageCreate,
  adminImageDelete,
  adminImageList,
  adminImageUpdate,
  adminProviderList,
  adminProviderSave,
  handleCustomImages,
  handleGalleryList,
  handleTimelineProviders,
} from './worker/gallery.js';
import {
  adminCodeCreate,
  adminCodeDelete,
  adminCodeList,
  adminKeyList,
  adminKeyRevoke,
  adminUserList,
  adminUserUpdate,
  handleAccountKeyCreate,
  handleAccountKeyRevoke,
  handleAccountOverview,
  handleAccountRedeem,
  handleAuthLogin,
  handleAuthMe,
  handleAuthRegister,
  handlePlans,
} from './worker/auth.js';
import { handleApiPing, handleWallpaper } from './worker/wallpaper.js';
import { recordGlobal } from './worker/usage.js';
import { handleNodeInfo, handleNodeStats } from './worker/node.js';

function usageEndpoint(path) {
  if (path.startsWith('/api/v1/wallpaper') || path === '/api/v1/ping') return 'wallpaper';
  if (path.startsWith('/api/quote')) return 'quote';
  if (path.startsWith('/api/hitokoto')) return 'hitokoto';
  if (path.startsWith('/api/ai')) return 'ai';
  if (path.startsWith('/api/images') || path.startsWith('/api/timeline')) return 'images';
  if (path.startsWith('/api/auth') || path.startsWith('/api/account')) return 'account';
  if (path.startsWith('/api/admin')) return 'admin';
  return 'other';
}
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
  handleAdminNodeStats,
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

  if (path === '/api/node/info') {
    if (method !== 'GET') return methodNotAllowed();
    return handleNodeInfo(request, env);
  }

  if (path === '/api/node/stats') {
    if (method !== 'GET') return methodNotAllowed();
    return handleNodeStats(request, env);
  }

  /* ---------------- 公开接口 ---------------- */

  if (path === '/api/version' || path === '/api/health') {    const runtime = await getAiRuntime(env);
    return json({
      code: 200,
      data: {
        name: 'xiaoyiy626-api',
        version: env.APP_VERSION || '0.0.0.2',
        runtime: 'cloudflare-workers',
        features: [
          'hitokoto',
          'quote-detail',
          'ai-relay',
          'cloudmail',
          'timeline',
          'link-check',
          'wallpaper-api',
          'user-account',
          'api-keys',
          'admin',
        ],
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

  /* ---------------- 精选句子与商业化接口 ---------------- */

  if (path === '/api/quote/random') {
    if (method !== 'GET') return methodNotAllowed();
    return handleQuoteRandom(request, env);
  }

  const quoteDetailMatch = path.match(/^\/api\/quote\/([^/]+)$/);
  if (quoteDetailMatch) {
    if (method !== 'GET') return methodNotAllowed();
    return handleQuoteDetail(request, env, decodeURIComponent(quoteDetailMatch[1]));
  }

  if (path === '/api/plans') {
    if (method !== 'GET') return methodNotAllowed();
    return handlePlans();
  }

  if (path === '/api/auth/register') {
    if (method !== 'POST') return methodNotAllowed();
    return handleAuthRegister(request, env);
  }

  if (path === '/api/auth/login') {
    if (method !== 'POST') return methodNotAllowed();
    return handleAuthLogin(request, env);
  }

  if (path === '/api/auth/me') {
    if (method !== 'GET') return methodNotAllowed();
    return handleAuthMe(request, env);
  }

  if (path === '/api/account/overview') {
    if (method !== 'GET') return methodNotAllowed();
    return handleAccountOverview(request, env);
  }

  if (path === '/api/account/keys') {
    if (method !== 'POST') return methodNotAllowed();
    return handleAccountKeyCreate(request, env);
  }

  const accountKeyMatch = path.match(/^\/api\/account\/keys\/([^/]+)$/);
  if (accountKeyMatch) {
    if (method !== 'DELETE') return methodNotAllowed();
    return handleAccountKeyRevoke(request, env, decodeURIComponent(accountKeyMatch[1]));
  }

  if (path === '/api/account/redeem') {
    if (method !== 'POST') return methodNotAllowed();
    return handleAccountRedeem(request, env);
  }

  if (path === '/api/v1/ping') {
    if (method !== 'GET') return methodNotAllowed();
    return handleApiPing(request, env);
  }

  const wallpaperMatch = path.match(/^\/api\/v1\/wallpaper\/(random|today|categories|pair)$/);
  if (wallpaperMatch) {
    if (method !== 'GET') return methodNotAllowed();
    return handleWallpaper(request, env, wallpaperMatch[1]);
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

  if (path === '/api/gallery/images') {
    if (method !== 'GET') return methodNotAllowed();
    return handleGalleryList(request, env);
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

    if (path === '/api/admin/upstream/stats') {
      if (method !== 'GET') return methodNotAllowed();
      return handleAdminNodeStats(request, env);
    }

    if (path === '/api/admin/users') {
      if (method !== 'GET') return methodNotAllowed();
      return adminUserList(request, env);
    }

    const adminUserMatch = path.match(/^\/api\/admin\/users\/([^/]+)$/);
    if (adminUserMatch) {
      if (method !== 'PUT') return methodNotAllowed();
      return adminUserUpdate(request, env, decodeURIComponent(adminUserMatch[1]));
    }

    if (path === '/api/admin/keys') {
      if (method !== 'GET') return methodNotAllowed();
      return adminKeyList(request, env);
    }

    const adminKeyMatch = path.match(/^\/api\/admin\/keys\/([^/]+)$/);
    if (adminKeyMatch) {
      if (method !== 'DELETE') return methodNotAllowed();
      return adminKeyRevoke(request, env, decodeURIComponent(adminKeyMatch[1]));
    }

    if (path === '/api/admin/codes') {
      if (method === 'GET') return adminCodeList(request, env);
      if (method === 'POST') return adminCodeCreate(request, env);
      return methodNotAllowed();
    }

    const adminCodeMatch = path.match(/^\/api\/admin\/codes\/([^/]+)$/);
    if (adminCodeMatch) {
      if (method !== 'DELETE') return methodNotAllowed();
      return adminCodeDelete(request, env, decodeURIComponent(adminCodeMatch[1]));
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

    if (path === '/api/admin/hitokoto/resequence') {
      if (method !== 'POST') return methodNotAllowed();
      return adminQuoteResequence(request, env);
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
      const id = decodeURIComponent(imageDeleteMatch[1]);
      if (method === 'PUT') return adminImageUpdate(request, env, id);
      if (method === 'DELETE') return adminImageDelete(request, env, id);
      return methodNotAllowed();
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
      if (
        request.method !== 'OPTIONS' &&
        url.pathname !== '/api/version' &&
        url.pathname !== '/api/health'
      ) {
        ctx.waitUntil(recordGlobal(env, usageEndpoint(url.pathname)));
      }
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

export { UsageCounter } from './worker/usage.js';
