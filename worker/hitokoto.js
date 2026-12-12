import { fail, json, readJson } from './http.js';
import {
  getQuotes,
  getSettings,
  normalizeQuote,
  saveQuotes,
} from './store.js';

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

function toPublicQuote(quote) {
  return {
    id: 0,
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
  if (!pool.length) return fail('句子库为空或没有匹配分类', 404);

  const quote = pool[Math.floor(Math.random() * pool.length)];
  return json({ code: 200, data: quoteSummary(quote) });
}

export async function handleQuoteDetail(request, env, id) {
  const quotes = await getQuotes(env);
  const quote = quotes.find((item) => item.id === id);
  if (!quote) return fail('句子不存在或已下架', 404);

  const related = (Array.isArray(quote.related) ? quote.related : [])
    .map((rid) => quotes.find((item) => item.id === rid))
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
  list = [...list].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const total = list.length;
  const items = list.slice((page - 1) * size, page * size);
  return json({ code: 200, data: { items, total, page, size } });
}

export async function adminQuoteCreate(request, env) {
  const body = await readJson(request);
  if (!body) return fail('请求体必须是 JSON', 400);
  let quote;
  try {
    quote = normalizeQuote(body);
  } catch (err) {
    return fail(err.message, 400);
  }
  const list = await getQuotes(env);
  list.unshift(quote);
  await saveQuotes(env, list);
  return json({ code: 200, data: quote });
}

export async function adminQuoteUpdate(request, env, id) {
  const body = await readJson(request);
  if (!body) return fail('请求体必须是 JSON', 400);
  const list = await getQuotes(env);
  const index = list.findIndex((item) => item.id === id);
  if (index < 0) return fail('一言不存在', 404);
  try {
    list[index] = normalizeQuote({ ...list[index], ...body, id });
  } catch (err) {
    return fail(err.message, 400);
  }
  await saveQuotes(env, list);
  return json({ code: 200, data: list[index] });
}

export async function adminQuoteDelete(request, env, id) {
  const list = await getQuotes(env);
  const next = list.filter((item) => item.id !== id);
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
  if (rawItems.length > 1000) return fail('单次最多导入 1000 条', 400);

  const list = await getQuotes(env);
  const existingIds = new Set(list.map((item) => item.id).filter(Boolean));
  let added = 0;
  let skipped = 0;
  for (const item of rawItems) {
    try {
      const quote = normalizeQuote(item);
      if (existingIds.has(quote.id)) {
        skipped += 1;
        continue;
      }
      existingIds.add(quote.id);
      list.unshift(quote);
      added += 1;
    } catch {
      skipped += 1;
    }
  }
  await saveQuotes(env, list);
  return json({ code: 200, data: { added, skipped, total: list.length } });
}
