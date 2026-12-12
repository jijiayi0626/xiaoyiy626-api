import { fail, json } from './http.js';
import { requireApiKey } from './auth.js';
import { getImages, getUpstreamConfig } from './store.js';
import { proxyUpstream, withHeaders } from './upstream.js';

function rateHeaders(auth) {
  return auth.headers || {};
}

function wallpaper(image) {
  return {
    id: image.id,
    title: image.title || '未命名壁纸',
    url: image.url,
    thumb: image.thumb || image.url,
    width: image.width || 0,
    height: image.height || 0,
    resolution:
      image.resolution ||
      (image.width && image.height ? `${image.width}x${image.height}` : ''),
    category: image.category || '未分类',
    tags: Array.isArray(image.tags) ? image.tags : [],
    author: image.author || image.from || '',
    source: image.from || '',
    license: image.license || '',
    created_at: image.created_at,
  };
}

function filterImages(images, url) {
  const category = (url.searchParams.get('category') || '').trim();
  const tag = (url.searchParams.get('tag') || '').trim();
  const orientation = (url.searchParams.get('orientation') || '').trim();

  return images.filter((image) => {
    if (category && (image.category || '未分类') !== category) return false;
    if (tag && !(Array.isArray(image.tags) ? image.tags : []).includes(tag)) return false;
    if (orientation) {
      const w = Number(image.width) || 0;
      const h = Number(image.height) || 0;
      if (!w || !h) return false;
      if (orientation === 'landscape' && w <= h) return false;
      if (orientation === 'portrait' && w >= h) return false;
      if (orientation === 'square' && Math.abs(w - h) > Math.min(w, h) * 0.1) return false;
    }
    return true;
  });
}

function randomItem(pool) {
  return pool[Math.floor(Math.random() * pool.length)];
}

function redirectTo(url, auth) {
  return new Response(null, {
    status: 302,
    headers: {
      Location: url,
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
      ...rateHeaders(auth),
    },
  });
}

export async function handleApiPing(request, env) {
  const auth = await requireApiKey(request, env);
  if (auth.error) return auth.error;

  return json(
    {
      code: 200,
      data: {
        ok: true,
        message: 'API Key 有效',
        plan: auth.plan,
        key: { name: auth.record.name, prefix: auth.record.prefix },
        quota: auth.quota,
        time: new Date().toISOString(),
      },
    },
    200,
    rateHeaders(auth)
  );
}

export async function handleWallpaper(request, env, action) {
  const auth = await requireApiKey(request, env);
  if (auth.error) return auth.error;

  const headers = rateHeaders(auth);
  const url = new URL(request.url);
  const config = await getUpstreamConfig(env);
  const images = (await getImages(env)).filter((item) => /^https?:\/\//i.test(item.url || ''));

  if (config.enabled && (config.mode === 'always' || !images.length)) {
    const proxied = await proxyUpstream(request, env, `/api/v1/wallpaper/${action}`);
    if (proxied) return withHeaders(proxied, headers);
  }

  if (!images.length) {
    return fail('壁纸库暂时为空，请稍后再试', 503, headers);
  }

  if (action === 'categories') {
    const map = new Map();
    for (const image of images) {
      const name = image.category || '未分类';
      map.set(name, (map.get(name) || 0) + 1);
    }
    const categories = [...map.entries()]
      .map(([name, count]) => ({ name, count }))
      .sort((a, b) => b.count - a.count);
    return json(
      {
        code: 200,
        data: {
          total: images.length,
          categories,
          updated_at: new Date().toISOString(),
        },
      },
      200,
      headers
    );
  }

  const pool = filterImages(images, url);
  if (!pool.length) return fail('没有符合条件的壁纸，请调整筛选参数', 404, headers);

  if (action === 'pair') {
    if (pool.length === 1) {
      const only = wallpaper(pool[0]);
      return json({ code: 200, data: { home: only, lock: only } }, 200, headers);
    }
    const first = randomItem(pool);
    let second = randomItem(pool);
    let guard = 0;
    while (second.id === first.id && guard < 10) {
      second = randomItem(pool);
      guard += 1;
    }
    return json(
      { code: 200, data: { home: wallpaper(first), lock: wallpaper(second) } },
      200,
      headers
    );
  }

  let image;
  if (action === 'today') {
    const day = Math.floor((Date.now() + 8 * 3600 * 1000) / 86400000);
    image = pool[day % pool.length];
  } else {
    image = randomItem(pool);
  }

  if (url.searchParams.get('format') === 'redirect') {
    return redirectTo(image.url, auth);
  }

  return json(
    {
      code: 200,
      data: {
        ...wallpaper(image),
        total: pool.length,
        requested_at: new Date().toISOString(),
      },
    },
    200,
    headers
  );
}
