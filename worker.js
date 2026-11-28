/**
 * xiaoyiy626 API — Cloudflare Worker 入口
 *
 * /api/* 由本 Worker 处理（见 wrangler.toml 的 run_worker_first）
 * 其余请求交给 Static Assets（Vue SPA，自动回退 index.html）
 *
 * 接口：
 *   GET  /api/version
 *   GET  /api/hitokoto          随机一言（转发 v1.hitokoto.cn）
 *   GET  /api/ai/models         可用模型与运行模式
 *   POST /api/ai/chat           统一对话接口（支持 SSE 流式）
 *   POST /api/ai/chat/completions  OpenAI 兼容接口
 */

const FALLBACK_VERSION = '0.0.6.2';

const CORS_HEADERS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Api-Key',
  'Access-Control-Max-Age': '86400',
};

const WORKERS_AI_MODELS = [
  { id: '@cf/meta/llama-4-scout-17b-16e-instruct', name: 'Llama 4 Scout 17B' },
  { id: '@cf/meta/llama-3.3-70b-instruct-fp8-fast', name: 'Llama 3.3 70B' },
  { id: '@cf/mistralai/mistral-small-3.1-24b-instruct', name: 'Mistral Small 3.1' },
];

function json(data, status = 200, extraHeaders = {}) {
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

function fail(message, status = 400, code = status) {
  return json({ code, message }, status);
}

function sseHeaders() {
  return {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-cache, no-transform',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
    ...CORS_HEADERS,
  };
}

function getAiConfig(env) {
  if (env.AI_API_KEY) {
    return {
      mode: 'openai',
      baseUrl: (env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, ''),
      apiKey: env.AI_API_KEY,
      defaultModel: env.AI_MODEL || 'gpt-4o-mini',
    };
  }
  if (env.AI) {
    return {
      mode: 'workers-ai',
      baseUrl: '',
      apiKey: '',
      defaultModel: env.AI_MODEL || '@cf/meta/llama-4-scout-17b-16e-instruct',
    };
  }
  return { mode: 'none', baseUrl: '', apiKey: '', defaultModel: '' };
}

function checkAccess(request, env) {
  if (!env.AI_ACCESS_TOKEN) return true;
  const auth = request.headers.get('Authorization') || '';
  const bearer = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  const key = request.headers.get('X-Api-Key') || bearer;
  return key === env.AI_ACCESS_TOKEN;
}

/* ============================================================
   随机一言
   ============================================================ */
async function handleHitokoto(request) {
  const url = new URL(request.url);
  const upstream = new URL('https://v1.hitokoto.cn/');

  const allow = ['c', 'encode', 'charset', 'callback'];
  for (const key of allow) {
    for (const value of url.searchParams.getAll(key)) {
      upstream.searchParams.append(key, value);
    }
  }
  const encode = upstream.searchParams.get('encode');
  if (encode && !['json', 'text', 'js'].includes(encode)) {
    return fail('encode 仅支持 json / text / js', 400);
  }

  try {
    const res = await fetch(upstream.toString(), {
      headers: {
        Accept: encode === 'text' ? 'text/plain' : 'application/json',
        Referer: 'https://api.inumc.dpdns.org/',
        'User-Agent': 'xiaoyiy626-api/0.0.6.2 (+https://api.inumc.dpdns.org)',
      },
      signal: AbortSignal.timeout(8000),
    });

    if (!res.ok) {
      return fail(`一言上游返回 ${res.status}`, 502);
    }

    const contentType = res.headers.get('Content-Type') || 'application/json; charset=utf-8';
    const body = await res.text();
    return new Response(body, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'no-store',
        ...CORS_HEADERS,
      },
    });
  } catch (err) {
    return fail(`一言上游请求失败：${err.message}`, 502);
  }
}

/* ============================================================
   AI 转发
   ============================================================ */
function normalizeMessages(body) {
  const raw = Array.isArray(body.messages) ? body.messages : null;
  let messages = [];

  if (raw) {
    messages = raw
      .filter((m) => m && typeof m === 'object')
      .map((m) => ({
        role: ['system', 'assistant', 'user'].includes(m.role) ? m.role : 'user',
        content: typeof m.content === 'string' ? m.content : '',
      }))
      .filter((m) => m.content);
  } else if (typeof body.message === 'string' && body.message.trim()) {
    if (typeof body.system === 'string' && body.system.trim()) {
      messages.push({ role: 'system', content: body.system.trim() });
    }
    messages.push({ role: 'user', content: body.message });
  }

  if (messages.length > 40) messages = messages.slice(-40);
  return messages.map((m) => ({ ...m, content: m.content.slice(0, 20000) }));
}

function clampNumber(value, min, max, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function pickModel(body, cfg) {
  return String(body.model || cfg.defaultModel || '').trim().slice(0, 120);
}

async function handleAiModels(request, env) {
  const cfg = getAiConfig(env);
  if (!checkAccess(request, env)) return fail('访问密钥无效', 401);

  if (cfg.mode === 'openai') {
    let models = [{ id: cfg.defaultModel, name: cfg.defaultModel }];
    try {
      const res = await fetch(`${cfg.baseUrl}/models`, {
        headers: { Authorization: `Bearer ${cfg.apiKey}` },
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        const data = await res.json();
        const list = Array.isArray(data.data) ? data.data : [];
        if (list.length) {
          models = list.slice(0, 60).map((m) => ({ id: m.id, name: m.id }));
        }
      }
    } catch {
      /* 忽略探测失败，使用默认模型 */
    }
    return json({ code: 200, data: { mode: cfg.mode, defaultModel: cfg.defaultModel, models } });
  }

  if (cfg.mode === 'workers-ai') {
    return json({
      code: 200,
      data: { mode: cfg.mode, defaultModel: cfg.defaultModel, models: WORKERS_AI_MODELS },
    });
  }

  return json({
    code: 200,
    data: {
      mode: 'none',
      defaultModel: '',
      models: [],
      message: '未配置 AI 上游：请设置 AI_API_KEY secret，或在 wrangler.toml 中启用 AI 绑定',
    },
  });
}

function sseStreamFromReader(reader, extractDelta, controller) {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  let buffer = '';
  let closed = false;

  const close = () => {
    if (closed) return;
    closed = true;
    controller.enqueue(encoder.encode('data: [DONE]\n\n'));
    controller.close();
  };

  return (async () => {
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let index;
        while ((index = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, index).trim();
          buffer = buffer.slice(index + 1);
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (payload === '[DONE]') {
            close();
            return;
          }
          try {
            const delta = extractDelta(JSON.parse(payload));
            if (delta) {
              controller.enqueue(encoder.encode(`data: ${JSON.stringify({ delta })}\n\n`));
            }
          } catch {
            /* 跳过无法解析的行 */
          }
        }
      }
      close();
    } catch (err) {
      if (!closed) {
        closed = true;
        controller.enqueue(
          encoder.encode(`data: ${JSON.stringify({ error: err.message || '流式响应中断' })}\n\n`)
        );
        controller.close();
      }
    }
  })();
}

async function workersAiChat({ messages, model, maxTokens, temperature, stream }, env) {
  const input = {
    messages,
    max_tokens: maxTokens,
    temperature,
  };

  if (!stream) {
    const out = await env.AI.run(model, { ...input, stream: false });
    return json({
      code: 200,
      data: {
        reply: out.response ?? '',
        model,
        mode: 'workers-ai',
        usage: out.usage || null,
      },
    });
  }

  const upstream = await env.AI.run(model, { ...input, stream: true });
  const normalized = new ReadableStream({
    start(controller) {
      sseStreamFromReader(
        upstream.getReader(),
        (obj) => (typeof obj.response === 'string' ? obj.response : ''),
        controller
      );
    },
  });
  return new Response(normalized, { headers: sseHeaders() });
}

async function openAiChat({ messages, model, maxTokens, temperature, stream }, cfg, request) {
  const payload = {
    model,
    messages,
    temperature,
    max_tokens: maxTokens,
    stream,
  };

  const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${cfg.apiKey}`,
    },
    body: JSON.stringify(payload),
    signal: request.signal,
  });

  if (!res.ok) {
    const text = await res.text();
    return fail(`AI 上游返回 ${res.status}：${text.slice(0, 500)}`, 502);
  }

  if (!stream) {
    const data = await res.json();
    const reply = data?.choices?.[0]?.message?.content || '';
    return json({
      code: 200,
      data: { reply, model: data.model || model, mode: 'openai', usage: data.usage || null },
    });
  }

  const normalized = new ReadableStream({
    start(controller) {
      sseStreamFromReader(
        res.body.getReader(),
        (obj) => {
          const delta = obj?.choices?.[0]?.delta;
          return typeof delta?.content === 'string' ? delta.content : '';
        },
        controller
      );
    },
  });
  return new Response(normalized, { headers: sseHeaders() });
}

async function handleAiChat(request, env) {
  if (!checkAccess(request, env)) return fail('访问密钥无效', 401);

  const cfg = getAiConfig(env);
  if (cfg.mode === 'none') {
    return fail('AI 服务未配置：请设置 AI_API_KEY secret 或启用 Workers AI 绑定', 503);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return fail('请求体必须是 JSON', 400);
  }

  const messages = normalizeMessages(body);
  if (!messages.length || !messages.some((m) => m.role === 'user')) {
    return fail('缺少用户消息（message 或 messages）', 400);
  }

  const model = pickModel(body, cfg);
  if (!model) return fail('缺少 model', 400);

  const maxTokens = clampNumber(body.max_tokens ?? body.maxTokens, 1, 2048, 512);
  const temperature = clampNumber(body.temperature, 0, 2, 0.7);
  const stream = body.stream !== false;

  try {
    if (cfg.mode === 'workers-ai') {
      return await workersAiChat({ messages, model, maxTokens, temperature, stream }, env);
    }
    return await openAiChat({ messages, model, maxTokens, temperature, stream }, cfg, request);
  } catch (err) {
    return fail(`AI 请求失败：${err.message}`, 502);
  }
}

/* OpenAI 兼容接口 */
async function handleOpenAiCompatible(request, env) {
  if (!checkAccess(request, env)) {
    return new Response(
      JSON.stringify({ error: { message: '访问密钥无效', type: 'invalid_request_error' } }),
      { status: 401, headers: { 'Content-Type': 'application/json', ...CORS_HEADERS } }
    );
  }

  const cfg = getAiConfig(env);
  if (cfg.mode === 'none') {
    return new Response(
      JSON.stringify({ error: { message: 'AI 服务未配置', type: 'server_error' } }),
      { status: 503, headers: { 'Content-Type': 'application/json', ...CORS_HEADERS } }
    );
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return new Response(JSON.stringify({ error: { message: '请求体必须是 JSON' } }), {
      status: 400,
      headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
    });
  }

  const messages = normalizeMessages(body);
  if (!messages.length) {
    return new Response(JSON.stringify({ error: { message: 'messages 不能为空' } }), {
      status: 400,
      headers: { 'Content-Type': 'application/json', ...CORS_HEADERS },
    });
  }

  const model = pickModel(body, cfg);
  const stream = body.stream === true;
  const maxTokens = clampNumber(body.max_tokens ?? body.maxTokens, 1, 2048, 512);
  const temperature = clampNumber(body.temperature, 0, 2, 0.7);

  if (cfg.mode === 'openai') {
    const res = await fetch(`${cfg.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${cfg.apiKey}`,
      },
      body: JSON.stringify({ ...body, model, stream }),
      signal: request.signal,
    });
    const headers = new Headers(res.headers);
    for (const [k, v] of Object.entries(CORS_HEADERS)) headers.set(k, v);
    headers.set('Cache-Control', 'no-store');
    return new Response(res.body, { status: res.status, headers });
  }

  // Workers AI → OpenAI 兼容格式
  try {
    if (!stream) {
      const out = await env.AI.run(model, {
        messages,
        max_tokens: maxTokens,
        temperature,
        stream: false,
      });
      return new Response(
        JSON.stringify({
          id: `chatcmpl-${crypto.randomUUID()}`,
          object: 'chat.completion',
          created: Math.floor(Date.now() / 1000),
          model,
          choices: [
            {
              index: 0,
              message: { role: 'assistant', content: out.response ?? '' },
              finish_reason: 'stop',
            },
          ],
          usage: out.usage || null,
        }),
        {
          headers: { 'Content-Type': 'application/json; charset=utf-8', ...CORS_HEADERS },
        }
      );
    }

    const upstream = await env.AI.run(model, {
      messages,
      max_tokens: maxTokens,
      temperature,
      stream: true,
    });
    const encoder = new TextEncoder();
    const decoder = new TextDecoder();
    const id = `chatcmpl-${crypto.randomUUID()}`;
    const created = Math.floor(Date.now() / 1000);

    const streamOut = new ReadableStream({
      start(controller) {
        const write = (obj) => controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
        const reader = upstream.getReader();
        let buffer = '';
        let closed = false;

        const finish = () => {
          if (closed) return;
          closed = true;
          write({
            id,
            object: 'chat.completion.chunk',
            created,
            model,
            choices: [{ index: 0, delta: {}, finish_reason: 'stop' }],
          });
          controller.enqueue(encoder.encode('data: [DONE]\n\n'));
          controller.close();
        };

        (async () => {
          try {
            while (true) {
              const { done, value } = await reader.read();
              if (done) break;
              buffer += decoder.decode(value, { stream: true });
              let i;
              while ((i = buffer.indexOf('\n')) >= 0) {
                const line = buffer.slice(0, i).trim();
                buffer = buffer.slice(i + 1);
                if (!line.startsWith('data:')) continue;
                const payload = line.slice(5).trim();
                if (payload === '[DONE]') {
                  finish();
                  return;
                }
                try {
                  const obj = JSON.parse(payload);
                  if (typeof obj.response === 'string' && obj.response) {
                    write({
                      id,
                      object: 'chat.completion.chunk',
                      created,
                      model,
                      choices: [{ index: 0, delta: { content: obj.response } }],
                    });
                  }
                } catch {
                  /* ignore */
                }
              }
            }
            finish();
          } catch (err) {
            controller.enqueue(
              encoder.encode(`data: ${JSON.stringify({ error: { message: err.message } })}\n\n`)
            );
            controller.close();
          }
        })();
      },
    });

    return new Response(streamOut, { headers: sseHeaders() });
  } catch (err) {
    return fail(`AI 请求失败：${err.message}`, 502);
  }
}

/* ============================================================
   路由
   ============================================================ */
async function handleApi(request, env) {
  const url = new URL(request.url);
  const path = url.pathname;

  if (request.method === 'OPTIONS') {
    return new Response(null, { status: 204, headers: CORS_HEADERS });
  }

  if (path === '/api/version' || path === '/api/health') {
    return json({
      code: 200,
      data: {
        name: 'xiaoyiy626-api',
        version: env.APP_VERSION || FALLBACK_VERSION,
        runtime: 'cloudflare-workers',
        features: ['hitokoto', 'ai-relay', 'cloudmail', 'timeline', 'link-check'],
        aiMode: getAiConfig(env).mode,
      },
    });
  }

  if (path === '/api/hitokoto') {
    if (request.method !== 'GET') return fail('仅支持 GET', 405);
    return handleHitokoto(request);
  }

  if (path === '/api/ai/models') {
    if (request.method !== 'GET') return fail('仅支持 GET', 405);
    return handleAiModels(request, env);
  }

  if (path === '/api/ai/chat') {
    if (request.method !== 'POST') return fail('仅支持 POST', 405);
    return handleAiChat(request, env);
  }

  if (path === '/api/ai/chat/completions') {
    if (request.method !== 'POST') return fail('仅支持 POST', 405);
    return handleOpenAiCompatible(request, env);
  }

  return fail('接口不存在', 404);
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (url.pathname.startsWith('/api/')) {
      try {
        return await handleApi(request, env);
      } catch (err) {
        return fail(`服务器内部错误：${err.message}`, 500);
      }
    }
    return env.ASSETS.fetch(request);
  },
};
