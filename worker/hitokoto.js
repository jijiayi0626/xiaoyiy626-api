import { fail, json, readJson } from './http.js';
import {
  getQuotes,
  getSettings,
  getUpstreamConfig,
  normalizeQuote,
  saveQuotes,
} from './store.js';
import { proxyUpstream } from './upstream.js';

export const HITOKOTO_TYPES = {
  a: '动画',
  b: '漫画',
  c: '游戏',
  d: '文学',
  e: '原创',
  f: '来自网络',
  g: '其他',
  h: '影视',
  i: '诗词',
  j: '网易云',
  k: '哲学',
  l: '抖机灵',
};

function quoteIdFromSeq(seq) {
  return `q${String(seq).padStart(4, '0')}`;
}

function nextQuoteSeq(list) {
  return list.reduce((max, item) => Math.max(max, Number(item.seq) || 0), 0) + 1;
}

function textKey(text) {
  return String(text || '').replace(/[^\u4e00-\u9fffA-Za-z0-9]/g, '');
}

function findQuote(quotes, id) {
  const key = String(id || '').trim();
  if (!key) return null;
  return (
    quotes.find((item) => item.id === key) ||
    quotes.find((item) => item.legacy_id === key) ||
    (/^\d+$/.test(key) ? quotes.find((item) => Number(item.seq) === Number(key)) : null) ||
    null
  );
}

function toPublicQuote(quote) {
  return {
    id: Number(quote.seq) || 0,
    uuid: quote.id,
    hitokoto: quote.text,
    type: quote.type || 'e',
    from: quote.from || '',
    from_who: quote.from_who || '',
    creator: 'custom',
    creator_uid: 0,
    reviewer: 0,
    commit_from: 'admin',
    created_at: String(Math.floor(new Date(quote.created_at).getTime() / 1000) || 0),
    length: quote.text.length,
    source: 'custom',
    detail_url: `/quote/${quote.id}`,
  };
}

function categoriesFrom(url) {
  return url.searchParams.getAll('c').filter((item) => item && HITOKOTO_TYPES[item]);
}

function customResponse(quote, url) {
  const encode = url.searchParams.get('encode') || 'json';
  if (encode === 'text') {
    const text = quote.from_who
      ? `${quote.text} —— ${quote.from_who}`
      : quote.from
        ? `${quote.text} —— ${quote.from}`
        : quote.text;
    return new Response(text, {
      headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*', 'X-Hitokoto-Source': 'custom' },
    });
  }

  const payload = toPublicQuote(quote);
  if (encode === 'js') {
    const callback = (url.searchParams.get('callback') || 'hitokoto').replace(/[^\w.$]/g, '');
    return new Response(`${callback}(${JSON.stringify(payload)})`, {
      headers: { 'Content-Type': 'application/javascript; charset=utf-8', 'Cache-Control': 'no-store', 'Access-Control-Allow-Origin': '*', 'X-Hitokoto-Source': 'custom' },
    });
  }

  return json(payload, 200, { 'X-Hitokoto-Source': 'custom' });
}

async function proxyRemote(url, env) {
  const upstream = new URL('https://v1.hitokoto.cn/');
  for (const key of ['c', 'encode', 'charset', 'callback']) {
    for (const value of url.searchParams.getAll(key)) {
      upstream.searchParams.append(key, value);
    }
  }

  const encode = upstream.searchParams.get('encode');
  if (encode && !['json', 'text', 'js'].includes(encode)) {
    return fail('encode 仅支持 json / text / js', 400);
  }

  const res = await fetch(upstream.toString(), {
    headers: {
      Accept: encode === 'text' ? 'text/plain' : 'application/json',
      Referer: 'https://api.inumc.dpdns.org/',
      'User-Agent': `xiaoyiy626-api/${env.APP_VERSION || '0.0.0.2'} (+https://api.inumc.dpdns.org)`,
    },
    signal: AbortSignal.timeout(8000),
  });

  if (!res.ok) {
    throw new Error(`一言上游返回 ${res.status}`);
  }

  const contentType = res.headers.get('Content-Type') || 'application/json; charset=utf-8';
  const body = await res.text();
  return new Response(body, {
    status: 200,
    headers: {
      'Content-Type': contentType,
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
      'X-Hitokoto-Source': 'remote',
    },
  });
}

export async function handleHitokoto(request, env) {
  const url = new URL(request.url);
  const upstreamConfig = await getUpstreamConfig(env);
  if (upstreamConfig.enabled && upstreamConfig.mode === 'always') {
    const proxied = await proxyUpstream(request, env, '/api/hitokoto');
    if (proxied) return proxied;
  }

  const settings = await getSettings(env);
  const override = url.searchParams.get('source');
  const mode = ['mix', 'custom', 'remote'].includes(override) ? override : settings.hitokotoMode;
  const categories = categoriesFrom(url);

  let quotes = await getQuotes(env);
  if (categories.length) {
    quotes = quotes.filter((quote) => categories.includes(quote.type));
  }

  if (mode === 'custom' || (mode === 'mix' && quotes.length && Math.random() < 0.5)) {
    if (!quotes.length) {
      if (mode === 'custom') return fail('自定义一言库为空或没有匹配分类', 404);
    } else {
      const quote = quotes[Math.floor(Math.random() * quotes.length)];
      return customResponse(quote, url);
    }
  }

  try {
    return await proxyRemote(url, env);
  } catch (err) {
    if (quotes.length) {
      return customResponse(quotes[Math.floor(Math.random() * quotes.length)], url);
    }
    return fail(`一言请求失败：${err.message}`, 502);
  }
}

export async function handleHitokotoStats(request, env) {
  const settings = await getSettings(env);
  const quotes = await getQuotes(env);
  const counts = {};
  for (const quote of quotes) {
    counts[quote.type] = (counts[quote.type] || 0) + 1;
  }
  return json({
    code: 200,
    data: {
      mode: settings.hitokotoMode,
      customCount: quotes.length,
      categories: counts,
    },
  });
}

/* ---------------- 精选句子：随机 / 详情 ---------------- */

function quoteSummary(quote) {
  return {
    id: quote.id,
    seq: Number(quote.seq) || 0,
    legacy_id: quote.legacy_id || '',
    text: quote.text,
    from: quote.from || '',
    from_who: quote.from_who || '',
    dynasty: quote.dynasty || '',
    type: quote.type || 'e',
    typeName: HITOKOTO_TYPES[quote.type] || '其他',
    tags: Array.isArray(quote.tags) ? quote.tags : [],
    created_at: quote.created_at,
    detailUrl: `/quote/${quote.id}`,
  };
}

function quoteDetail(quote) {
  return {
    ...quoteSummary(quote),
    appreciation: quote.appreciation || '',
    background: quote.background || '',
    related: Array.isArray(quote.related) ? quote.related : [],
  };
}

export async function handleQuoteRandom(request, env) {
  const url = new URL(request.url);
  const quotes = await getQuotes(env);
  const categories = categoriesFrom(url);
  const exclude = new Set(
    String(url.searchParams.get('exclude') || '')
      .split(',')
      .map((item) => item.trim())
      .filter(Boolean)
  );

  let pool = categories.length ? quotes.filter((item) => categories.includes(item.type)) : quotes;
  if (exclude.size) {
    const remaining = pool.filter((item) => !exclude.has(item.id));
    if (remaining.length) pool = remaining;
  }

  const config = await getUpstreamConfig(env);
  if (config.enabled && (config.mode === 'always' || !pool.length)) {
    const proxied = await proxyUpstream(request, env, '/api/quote/random');
    if (proxied) return proxied;
  }

  if (!pool.length) return fail('句子库为空或没有匹配分类', 404);

  const quote = pool[Math.floor(Math.random() * pool.length)];
  return json({ code: 200, data: quoteSummary(quote) });
}

export async function handleQuoteDetail(request, env, id) {
  const quotes = await getQuotes(env);
  const quote = findQuote(quotes, id);

  const config = await getUpstreamConfig(env);
  if (config.enabled && (config.mode === 'always' || !quote)) {
    const proxied = await proxyUpstream(request, env, `/api/quote/${encodeURIComponent(id)}`);
    if (proxied) return proxied;
  }

  if (!quote) return fail('句子不存在或已下架', 404);

  const related = (Array.isArray(quote.related) ? quote.related : [])
    .map((rid) => findQuote(quotes, rid))
    .filter(Boolean)
    .slice(0, 6)
    .map(quoteSummary);

  return json({ code: 200, data: { ...quoteDetail(quote), related } });
}

/* ---------------- 后台：一言库 ---------------- */

export async function adminQuoteList(request, env) {
  const url = new URL(request.url);
  const q = (url.searchParams.get('q') || '').trim().toLowerCase();
  const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
  const size = Math.min(100, Math.max(1, Number(url.searchParams.get('size')) || 20));

  let list = await getQuotes(env);
  if (q) {
    list = list.filter((item) =>
      `${item.text} ${item.from} ${item.from_who}`.toLowerCase().includes(q)
    );
  }
  list = [...list].sort((a, b) => {
    const diff = (Number(b.seq) || 0) - (Number(a.seq) || 0);
    if (diff) return diff;
    return String(b.created_at).localeCompare(String(a.created_at));
  });
  const total = list.length;
  const items = list.slice((page - 1) * size, page * size);
  return json({ code: 200, data: { items, total, page, size } });
}

export async function adminQuoteCreate(request, env) {
  const body = await readJson(request);
  if (!body) return fail('请求体必须是 JSON', 400);
  const list = [...(await getQuotes(env))];
  let quote;
  try {
    quote = normalizeQuote(body);
  } catch (err) {
    return fail(err.message, 400);
  }
  if (list.some((item) => textKey(item.text) === textKey(quote.text))) {
    return fail('句子已存在', 409);
  }
  const seq = nextQuoteSeq(list);
  quote.id = quoteIdFromSeq(seq);
  quote.seq = seq;
  if (!quote.legacy_id && body.id) quote.legacy_id = String(body.id).trim().slice(0, 64);
  list.unshift(quote);
  await saveQuotes(env, list);
  return json({ code: 200, data: quote });
}

export async function adminQuoteUpdate(request, env, id) {
  const body = await readJson(request);
  if (!body) return fail('请求体必须是 JSON', 400);
  const list = [...(await getQuotes(env))];
  const index = list.findIndex((item) => item.id === id || item.legacy_id === id);
  if (index < 0) return fail('一言不存在', 404);
  const current = list[index];
  try {
    list[index] = normalizeQuote({
      ...current,
      ...body,
      id: current.id,
      seq: current.seq,
      legacy_id: current.legacy_id,
    });
  } catch (err) {
    return fail(err.message, 400);
  }
  await saveQuotes(env, list);
  return json({ code: 200, data: list[index] });
}

export async function adminQuoteDelete(request, env, id) {
  const list = await getQuotes(env);
  const next = list.filter((item) => item.id !== id && item.legacy_id !== id);
  if (next.length === list.length) return fail('一言不存在', 404);
  await saveQuotes(env, next);
  return json({ code: 200, data: { deleted: 1 } });
}

export async function adminQuoteBulk(request, env) {
  const body = await readJson(request);
  if (!body) return fail('请求体必须是 JSON', 400);

  const rawItems = Array.isArray(body.items)
    ? body.items
    : String(body.lines || '')
        .split(/\r?\n/)
        .map((line) => line.trim())
        .filter(Boolean)
        .map((line) => {
          const parts = line.split(/\s*[|\t]\s*/);
          return {
            text: parts[0],
            from: parts[1] || '',
            from_who: parts[2] || '',
            type: parts[3] || 'e',
            dynasty: parts[4] || '',
            tags: parts[5] || '',
          };
        });

  if (!rawItems.length) return fail('没有可导入的内容', 400);
  if (rawItems.length > 5000) return fail('单次最多导入 5000 条', 400);

  const list = [...(await getQuotes(env))];
  const existingTexts = new Set(list.map((item) => textKey(item.text)));
  let seq = nextQuoteSeq(list);
  let added = 0;
  let skipped = 0;
  for (const item of rawItems) {
    try {
      const quote = normalizeQuote(item);
      const key = textKey(quote.text);
      if (existingTexts.has(key)) {
        skipped += 1;
        continue;
      }
      quote.id = quoteIdFromSeq(seq);
      quote.seq = seq;
      seq += 1;
      existingTexts.add(key);
      list.unshift(quote);
      added += 1;
    } catch {
      skipped += 1;
    }
  }
  await saveQuotes(env, list);
  return json({ code: 200, data: { added, skipped, total: list.length } });
}

export async function adminQuoteResequence(request, env) {
  const list = await getQuotes(env);
  if (!list.length) {
    return json({ code: 200, data: { total: 0, changed: 0, skipped: true } });
  }
  if (list.every((item) => Number(item.seq) > 0 && /^q\d+$/.test(String(item.id)))) {
    return json({ code: 200, data: { total: list.length, changed: 0, skipped: true } });
  }

  const ordered = [...list].reverse();
  const mapping = new Map();
  ordered.forEach((item, index) => {
    mapping.set(item.id, quoteIdFromSeq(index + 1));
  });

  const next = ordered.map((item, index) => {
    const seq = index + 1;
    const id = quoteIdFromSeq(seq);
    const oldId = String(item.id || '');
    return {
      ...item,
      id,
      seq,
      legacy_id: item.legacy_id || (oldId && oldId !== id ? oldId : ''),
      related: (Array.isArray(item.related) ? item.related : [])
        .map((rid) => mapping.get(rid) || rid)
        .filter((rid) => rid && rid !== id),
    };
  }).reverse();

  await saveQuotes(env, next);
  return json({
    code: 200,
    data: {
      total: next.length,
      changed: next.length,
      first: next[next.length - 1].id,
      last: next[0].id,
    },
  });
}
