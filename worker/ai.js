import { fail, json, readJson, sseHeaders } from './http.js';
import {
  DEFAULT_WORKERS_MODEL,
  WORKERS_AI_MODELS,
  getAiStatus,
  getEndpoints,
  getSettings,
  nextRoundRobin,
  normalizeEndpoint,
  saveAiStatus,
  saveEndpoints,
  setEndpointStatus,
} from './store.js';

const HEALTH_WINDOW_MS = 30 * 60 * 1000;

/* ---------------- 运行模式 ---------------- */

export async function getAiRuntime(env) {
  const settings = await getSettings(env);
  const stored = (await getEndpoints(env)).filter((item) => item.enabled);

  if (stored.length) {
    return {
      mode: 'pool',
      endpoints: stored,
      settings,
      defaultModel: settings.aiDefaultModel || stored[0].model || '',
      models: aggregateModels(stored),
    };
  }

  if (env.AI_API_KEY) {
    const endpoint = {
      id: 'env',
      name: '环境变量通道',
      baseUrl: (env.AI_BASE_URL || 'https://api.openai.com/v1').replace(/\/+$/, ''),
      apiKey: env.AI_API_KEY,
      model: env.AI_MODEL || 'gpt-4o-mini',
      enabled: true,
    };
    return {
      mode: 'openai',
      endpoints: [endpoint],
      settings,
      defaultModel: endpoint.model,
      models: [{ id: endpoint.model, name: endpoint.model }],
    };
  }

  if (env.AI) {
    return {
      mode: 'workers-ai',
      endpoints: [],
      settings,
      defaultModel: env.AI_MODEL || DEFAULT_WORKERS_MODEL,
      models: WORKERS_AI_MODELS,
    };
  }

  return { mode: 'none', endpoints: [], settings, defaultModel: '', models: [] };
}

function aggregateModels(endpoints) {
  const seen = new Set();
  const models = [];
  for (const endpoint of endpoints) {
    if (!endpoint.model || seen.has(endpoint.model)) continue;
    seen.add(endpoint.model);
    models.push({ id: endpoint.model, name: `${endpoint.name} · ${endpoint.model}` });
  }
  return models;
}

function checkAccess(request, env) {
  if (!env.AI_ACCESS_TOKEN) return true;
  const auth = request.headers.get('Authorization') || '';
  const bearer = auth.toLowerCase().startsWith('bearer ') ? auth.slice(7).trim() : '';
  const key = request.headers.get('X-Api-Key') || bearer;
  return key === env.AI_ACCESS_TOKEN;
}

function normalizeMessages(body) {
  const raw = Array.isArray(body.messages) ? body.messages : null;
  let messages = [];

  if (raw) {
    messages = raw
      .filter((item) => item && typeof item === 'object')
      .map((item) => ({
        role: ['system', 'assistant', 'user'].includes(item.role) ? item.role : 'user',
        content: typeof item.content === 'string' ? item.content : '',
      }))
      .filter((item) => item.content);
  } else if (typeof body.message === 'string' && body.message.trim()) {
    if (typeof body.system === 'string' && body.system.trim()) {
      messages.push({ role: 'system', content: body.system.trim() });
    }
    messages.push({ role: 'user', content: body.message });
  }

  if (messages.length > 40) messages = messages.slice(-40);
  return messages.map((item) => ({ ...item, content: item.content.slice(0, 20000) }));
}

function clampNumber(value, min, max, fallback) {
  const number = Number(value);
  if (!Number.isFinite(number)) return fallback;
  return Math.min(max, Math.max(min, number));
}

function candidatesFor(runtime, requestedModel, statuses) {
  let list = runtime.endpoints;
  if (requestedModel) {
    const matched = list.filter((item) => item.model === requestedModel);
    if (matched.length) list = matched;
  }

  const healthy = list.filter((item) => {
    const status = statuses[item.id];
    if (!status || status.ok !== false) return true;
    return Date.now() - new Date(status.checkedAt).getTime() > HEALTH_WINDOW_MS;
  });
  return healthy.length ? healthy : list;
}

function modelFor(endpoint, requestedModel, runtime) {
  if (requestedModel && endpoint.model === requestedModel) return requestedModel;
  return endpoint.model || runtime.defaultModel || requestedModel;
}

/* ---------------- 上游请求 ---------------- */

async function callOpenAi(endpoint, payload, signal) {
  const res = await fetch(`${endpoint.baseUrl}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(endpoint.apiKey ? { Authorization: `Bearer ${endpoint.apiKey}` } : {}),
    },
    body: JSON.stringify(payload),
    signal,
  });

  if (!res.ok) {
    const text = await res.text();
    const error = new Error(`${endpoint.name} 返回 ${res.status}：${text.slice(0, 300)}`);
    error.status = res.status;
    throw error;
  }
  return res;
}

function normalizeUpstreamStream(res, extractDelta) {
  const encoder = new TextEncoder();
  const decoder = new TextDecoder();
  const stream = new ReadableStream({
    start(controller) {
      const reader = res.body.getReader();
      let buffer = '';
      let closed = false;

      const close = () => {
        if (closed) return;
        closed = true;
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      };

      (async () => {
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
    },
  });

  return new Response(stream, { headers: sseHeaders() });
}

function corsCopyResponse(res) {
  const headers = new Headers();
  headers.set('Content-Type', res.headers.get('Content-Type') || 'application/json; charset=utf-8');
  headers.set('Cache-Control', 'no-store');
  headers.set('Access-Control-Allow-Origin', '*');
  return new Response(res.body, { status: res.status, headers });
}

/* ---------------- Workers AI ---------------- */

async function workersAiChat({ messages, model, maxTokens, temperature, stream }, env) {
  const input = { messages, max_tokens: maxTokens, temperature };

  if (!stream) {
    const out = await env.AI.run(model, { ...input, stream: false });
    return json({
      code: 200,
      data: { reply: out.response ?? '', model, mode: 'workers-ai', provider: 'Workers AI', usage: out.usage || null },
    });
  }

  const upstream = await env.AI.run(model, { ...input, stream: true });
  return normalizeUpstreamStream(
    { body: upstream },
    (obj) => (typeof obj.response === 'string' ? obj.response : '')
  );
}

async function workersAiCompatible({ messages, model, maxTokens, temperature, stream }, env) {
  if (!stream) {
    const out = await env.AI.run(model, { ...inputBase(messages, maxTokens, temperature), stream: false });
    return json({
      id: `chatcmpl-${crypto.randomUUID()}`,
      object: 'chat.completion',
      created: Math.floor(Date.now() / 1000),
      model,
      choices: [{ index: 0, message: { role: 'assistant', content: out.response ?? '' }, finish_reason: 'stop' }],
      usage: out.usage || null,
    });
  }

  const upstream = await env.AI.run(model, { ...inputBase(messages, maxTokens, temperature), stream: true });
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
        write({ id, object: 'chat.completion.chunk', created, model, choices: [{ index: 0, delta: {}, finish_reason: 'stop' }] });
        controller.enqueue(encoder.encode('data: [DONE]\n\n'));
        controller.close();
      };

      (async () => {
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
                finish();
                return;
              }
              try {
                const obj = JSON.parse(payload);
                if (typeof obj.response === 'string' && obj.response) {
                  write({ id, object: 'chat.completion.chunk', created, model, choices: [{ index: 0, delta: { content: obj.response } }] });
                }
              } catch {
                /* ignore */
              }
            }
          }
          finish();
        } catch (err) {
          controller.enqueue(encoder.encode(`data: ${JSON.stringify({ error: { message: err.message } })}\n\n`));
          controller.close();
        }
      })();
    },
  });

  return new Response(streamOut, { headers: sseHeaders() });
}

function inputBase(messages, maxTokens, temperature) {
  return { messages, max_tokens: maxTokens, temperature };
}

/* ---------------- 公开接口 ---------------- */

export async function handleAiModels(request, env, ctx) {
  if (!checkAccess(request, env)) return fail('访问密钥无效', 401);
  const runtime = await getAiRuntime(env);
  if (ctx?.waitUntil) ctx.waitUntil(maybeRunHealthCheck(env, ctx));
  const statuses = await getAiStatus(env);
  return json({
    code: 200,
    data: {
      mode: runtime.mode,
      defaultModel: runtime.defaultModel,
      models: runtime.models,
      endpoints: runtime.endpoints.map((item) => ({
        id: item.id,
        name: item.name,
        model: item.model,
        status: statuses[item.id] || null,
      })),
    },
  });
}

export async function handleAiChat(request, env, ctx) {
  if (!checkAccess(request, env)) return fail('访问密钥无效', 401);
  const runtime = await getAiRuntime(env);
  if (ctx?.waitUntil) ctx.waitUntil(maybeRunHealthCheck(env, ctx));
  if (runtime.mode === 'none') {
    return fail('AI 服务未配置：请在后台添加 OpenAI 通道，或设置 AI_API_KEY / 启用 Workers AI', 503);
  }

  const body = await readJson(request);
  if (!body) return fail('请求体必须是 JSON', 400);
  const messages = normalizeMessages(body);
  if (!messages.length || !messages.some((item) => item.role === 'user')) {
    return fail('缺少用户消息（message 或 messages）', 400);
  }

  const stream = body.stream !== false;
  const maxTokens = clampNumber(body.max_tokens ?? body.maxTokens, 1, 2048, 512);
  const temperature = clampNumber(body.temperature, 0, 2, 0.7);
  const requestedModel = String(body.model || '').trim().slice(0, 120);

  if (runtime.mode === 'workers-ai') {
    const model = requestedModel || runtime.defaultModel;
    try {
      return await workersAiChat({ messages, model, maxTokens, temperature, stream }, env);
    } catch (err) {
      return fail(`AI 请求失败：${err.message}`, 502);
    }
  }

  const statuses = await getAiStatus(env);
  let candidates = candidatesFor(runtime, requestedModel, statuses);
  if (runtime.mode === 'pool' && runtime.settings.aiStrategy === 'round-robin' && candidates.length > 1) {
    const index = await nextRoundRobin(env, candidates.length);
    candidates = [candidates[index]];
  }

  let lastError = null;
  for (const endpoint of candidates) {
    const model = modelFor(endpoint, requestedModel, runtime);
    try {
      const res = await callOpenAi(
        endpoint,
        { model, messages, temperature, max_tokens: maxTokens, stream },
        request.signal
      );
      if (stream) {
        return normalizeUpstreamStream(res, (obj) => {
          const delta = obj?.choices?.[0]?.delta;
          return typeof delta?.content === 'string' ? delta.content : '';
        });
      }
      const data = await res.json();
      return json({
        code: 200,
        data: {
          reply: data?.choices?.[0]?.message?.content || '',
          model: data.model || model,
          mode: runtime.mode,
          provider: endpoint.name,
          usage: data.usage || null,
        },
      });
    } catch (err) {
      lastError = err;
    }
  }

  return fail(`AI 请求失败：${lastError ? lastError.message : '没有可用通道'}`, 502);
}

export async function handleOpenAiCompatible(request, env, ctx) {
  const unauthorized = () =>
    new Response(JSON.stringify({ error: { message: '访问密钥无效', type: 'invalid_request_error' } }), {
      status: 401,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });

  if (!checkAccess(request, env)) return unauthorized();
  const runtime = await getAiRuntime(env);
  if (ctx?.waitUntil) ctx.waitUntil(maybeRunHealthCheck(env, ctx));
  if (runtime.mode === 'none') {
    return new Response(JSON.stringify({ error: { message: 'AI 服务未配置', type: 'server_error' } }), {
      status: 503,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });
  }

  const body = await readJson(request);
  if (!body) {
    return new Response(JSON.stringify({ error: { message: '请求体必须是 JSON' } }), {
      status: 400,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });
  }

  const messages = normalizeMessages(body);
  if (!messages.length) {
    return new Response(JSON.stringify({ error: { message: 'messages 不能为空' } }), {
      status: 400,
      headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' },
    });
  }

  const stream = body.stream === true;
  const maxTokens = clampNumber(body.max_tokens ?? body.maxTokens, 1, 2048, 512);
  const temperature = clampNumber(body.temperature, 0, 2, 0.7);
  const requestedModel = String(body.model || '').trim().slice(0, 120);

  if (runtime.mode === 'workers-ai') {
    try {
      const model = requestedModel || runtime.defaultModel;
      return await workersAiCompatible({ messages, model, maxTokens, temperature, stream }, env);
    } catch (err) {
      return fail(`AI 请求失败：${err.message}`, 502);
    }
  }

  const statuses = await getAiStatus(env);
  let candidates = candidatesFor(runtime, requestedModel, statuses);
  if (runtime.mode === 'pool' && runtime.settings.aiStrategy === 'round-robin' && candidates.length > 1) {
    const index = await nextRoundRobin(env, candidates.length);
    candidates = [candidates[index]];
  }

  let lastError = null;
  for (const endpoint of candidates) {
    const model = modelFor(endpoint, requestedModel, runtime);
    try {
      const res = await callOpenAi(
        endpoint,
        { ...body, model, messages, stream, max_tokens: maxTokens, temperature },
        request.signal
      );
      return corsCopyResponse(res);
    } catch (err) {
      lastError = err;
    }
  }

  return new Response(
    JSON.stringify({ error: { message: lastError ? lastError.message : '没有可用通道', type: 'upstream_error' } }),
    { status: 502, headers: { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' } }
  );
}

/* ---------------- 测活 ---------------- */

export async function testEndpoint(endpoint) {
  const started = Date.now();
  const headers = endpoint.apiKey ? { Authorization: `Bearer ${endpoint.apiKey}` } : {};

  try {
    let res = await fetch(`${endpoint.baseUrl}/models`, {
      headers,
      signal: AbortSignal.timeout(10000),
    });
    let detail = `models HTTP ${res.status}`;

    if (res.status === 404 || res.status === 405) {
      res = await fetch(`${endpoint.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { ...headers, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: endpoint.model || 'gpt-3.5-turbo',
          messages: [{ role: 'user', content: 'ping' }],
          max_tokens: 1,
          stream: false,
        }),
        signal: AbortSignal.timeout(12000),
      });
      detail = `chat HTTP ${res.status}`;
    }

    const ok = res.ok;
    let error = '';
    if (!ok) {
      error = (await res.text()).slice(0, 200);
    }
    return {
      ok,
      latency: Date.now() - started,
      checkedAt: new Date().toISOString(),
      detail,
      error,
    };
  } catch (err) {
    return {
      ok: false,
      latency: Date.now() - started,
      checkedAt: new Date().toISOString(),
      detail: 'network error',
      error: err.message,
    };
  }
}

export async function testAllEndpoints(env) {
  const endpoints = (await getEndpoints(env)).filter((item) => item.enabled);
  if (!endpoints.length) return [];

  const statuses = await getAiStatus(env);
  const results = await Promise.all(
    endpoints.map(async (endpoint) => {
      const status = await testEndpoint(endpoint);
      statuses[endpoint.id] = status;
      return { id: endpoint.id, name: endpoint.name, ...status };
    })
  );
  await saveAiStatus(env, statuses);
  return results;
}

export async function runScheduledHealthCheck(env) {
  try {
    await testAllEndpoints(env);
  } catch (err) {
    console.error('AI health check failed:', err.message);
  }
}

/**
 * 账号 Cron 配额不足时的兜底：有 AI 流量且通道超过 15 分钟未测活时，
 * 在后台异步补一次测活，并用 KV 锁避免并发重复检测。
 */
export async function maybeRunHealthCheck(env, ctx) {
  if (!env.CONFIG) return;
  try {
    const endpoints = (await getEndpoints(env)).filter((item) => item.enabled);
    if (!endpoints.length) return;

    const statuses = await getAiStatus(env);
    const stale = endpoints.some((endpoint) => {
      const status = statuses[endpoint.id];
      if (!status?.checkedAt) return true;
      return Date.now() - new Date(status.checkedAt).getTime() > 15 * 60 * 1000;
    });
    if (!stale) return;

    const lock = await env.CONFIG.get('ai_health_lock');
    if (lock) return;
    await env.CONFIG.put('ai_health_lock', '1', { expirationTtl: 600 });

    const task = testAllEndpoints(env).catch((err) => {
      console.error('AI lazy health check failed:', err.message);
    });
    if (ctx?.waitUntil) {
      ctx.waitUntil(task);
    } else {
      await task;
    }
  } catch (err) {
    console.error('AI lazy health check skipped:', err.message);
  }
}

/* ---------------- 后台：AI 通道 ---------------- */

function maskKey(key) {
  if (!key) return '';
  if (key.length <= 8) return `${key.slice(0, 2)}****`;
  return `${key.slice(0, 4)}****${key.slice(-4)}`;
}

export async function adminEndpointList(request, env) {
  const endpoints = await getEndpoints(env);
  const statuses = await getAiStatus(env);
  return json({
    code: 200,
    data: {
      endpoints: endpoints.map((item) => ({
        ...item,
        apiKey: maskKey(item.apiKey),
        hasKey: Boolean(item.apiKey),
        status: statuses[item.id] || null,
      })),
      strategy: (await getSettings(env)).aiStrategy,
      defaultModel: (await getSettings(env)).aiDefaultModel,
    },
  });
}

export async function adminEndpointCreate(request, env) {
  const body = await readJson(request);
  if (!body) return fail('请求体必须是 JSON', 400);
  let endpoint;
  try {
    endpoint = normalizeEndpoint(body);
  } catch (err) {
    return fail(err.message, 400);
  }
  const list = await getEndpoints(env);
  list.push(endpoint);
  await saveEndpoints(env, list);
  return json({ code: 200, data: { ...endpoint, apiKey: maskKey(endpoint.apiKey), hasKey: Boolean(endpoint.apiKey) } });
}

export async function adminEndpointUpdate(request, env, id) {
  const body = await readJson(request);
  if (!body) return fail('请求体必须是 JSON', 400);
  const list = await getEndpoints(env);
  const index = list.findIndex((item) => item.id === id);
  if (index < 0) return fail('通道不存在', 404);

  const current = list[index];
  const merged = {
    ...current,
    name: body.name !== undefined ? body.name : current.name,
    baseUrl: body.baseUrl !== undefined ? body.baseUrl : current.baseUrl,
    model: body.model !== undefined ? body.model : current.model,
    enabled: body.enabled !== undefined ? Boolean(body.enabled) : current.enabled,
    apiKey: body.apiKey ? body.apiKey : current.apiKey,
  };
  if (body.clearKey === true) merged.apiKey = '';

  try {
    list[index] = normalizeEndpoint(merged);
  } catch (err) {
    return fail(err.message, 400);
  }
  await saveEndpoints(env, list);
  const saved = list[index];
  return json({ code: 200, data: { ...saved, apiKey: maskKey(saved.apiKey), hasKey: Boolean(saved.apiKey) } });
}

export async function adminEndpointDelete(request, env, id) {
  const list = await getEndpoints(env);
  const next = list.filter((item) => item.id !== id);
  if (next.length === list.length) return fail('通道不存在', 404);
  await saveEndpoints(env, next);
  const statuses = await getAiStatus(env);
  delete statuses[id];
  await saveAiStatus(env, statuses);
  return json({ code: 200, data: { deleted: 1 } });
}

export async function adminEndpointTest(request, env, id) {
  const endpoints = await getEndpoints(env);
  const endpoint = endpoints.find((item) => item.id === id);
  if (!endpoint) return fail('通道不存在', 404);
  const status = await testEndpoint(endpoint);
  await setEndpointStatus(env, id, status);
  return json({ code: 200, data: { id, name: endpoint.name, ...status } });
}

export async function adminTestAll(request, env) {
  const results = await testAllEndpoints(env);
  return json({ code: 200, data: { results } });
}
