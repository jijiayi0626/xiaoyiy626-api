import { fail, json, readJson } from './http.js';
import {
  getImages,
  getProviders,
  getSettings,
  getUpstreamConfig,
  normalizeImage,
  saveImages,
  saveProviders,
} from './store.js';
import { proxyUpstream } from './upstream.js';

async function publicProviders(env) {
  const providers = (await getProviders(env))
    .filter((item) => item.enabled)
    .map((item) => ({ id: item.id, name: item.name, type: item.type }));
  const settings = await getSettings(env);
  const images = await getImages(env);
  if (settings.customGalleryEnabled && images.length) {
    providers.push({ id: 'custom', name: '自定义图库', type: '本地' });
  }
  return providers;
}

export async function handleTimelineProviders(request, env) {
  return json({ code: 200, data: { providers: await publicProviders(env) } });
}

function imagePayload(image, total) {
  return {
    status: 1,
    count: total,
    data: {
      imgurl: image.url,
      thumburl: image.thumb || image.url,
      title: image.title || '自定义图库',
      copyright: image.author || image.from || '自定义图库',
      copyrightrich: image.author || image.from || '自定义图库',
      reldate: new Date(image.created_at).toLocaleDateString('zh-CN'),
      width: image.width || 0,
      height: image.height || 0,
      catehowname: image.category || '自定义图库',
      catewhatname: (Array.isArray(image.tags) ? image.tags : []).join(' / ') || image.from || '',
      license: image.license || '',
      source: 'custom',
    },
  };
}

export async function handleCustomImages(request, env, mode, version = 'v2') {
  const url = new URL(request.url);
  const images = await getImages(env);
  const config = await getUpstreamConfig(env);

  if (config.enabled && (config.mode === 'always' || !images.length)) {
    const path = `/api/images/${mode}${mode === 'cate' ? `/${version}` : ''}`;
    const proxied = await proxyUpstream(request, env, path);
    if (proxied) return proxied;
  }

  if (!images.length) return fail('自定义图库为空，请先在后台添加图片', 404);

  if (mode === 'cate') {
    return json({
      status: 1,
      count: 1,
      data: [
        {
          id: 'custom',
          name: '自定义图库',
          version,
          count: images.length,
          blink: 0,
          score: 0,
        },
      ],
    });
  }

  let image;
  if (mode === 'today') {
    const day = Math.floor(Date.now() / 86400000);
    image = images[day % images.length];
  } else {
    image = images[Math.floor(Math.random() * images.length)];
  }

  if (url.searchParams.get('json') === '1' || url.searchParams.get('format') === 'json') {
    return json(imagePayload(image, images.length));
  }

  return new Response(null, {
    status: 302,
    headers: {
      Location: image.url,
      'Cache-Control': 'no-store',
      'Access-Control-Allow-Origin': '*',
    },
  });
}

/* ---------------- 公开：图库列表 ---------------- */

function publicImage(image) {
  return {
    id: image.id,
    url: image.url,
    thumb: image.thumb || image.url,
    title: image.title || '',
    from: image.from || '',
    category: image.category || '未分类',
    tags: Array.isArray(image.tags) ? image.tags : [],
    author: image.author || '',
    license: image.license || '',
    resolution: image.resolution || (image.width && image.height ? `${image.width}×${image.height}` : ''),
    width: image.width || 0,
    height: image.height || 0,
    created_at: image.created_at,
  };
}

export async function handleGalleryList(request, env) {
  const url = new URL(request.url);
  const settings = await getSettings(env);
  if (!settings.customGalleryEnabled) {
    return json({ code: 200, data: { items: [], total: 0, categories: [], tags: [] } });
  }

  let images = await getImages(env);
  const config = await getUpstreamConfig(env);
  if (!images.length && config.enabled) {
    const proxied = await proxyUpstream(request, env, `/api/gallery/images${url.search}`);
    if (proxied) return proxied;
  }

  const category = (url.searchParams.get('category') || '').trim();
  const tag = (url.searchParams.get('tag') || '').trim().toLowerCase();
  const q = (url.searchParams.get('q') || '').trim().toLowerCase();
  const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
  const size = Math.min(60, Math.max(1, Number(url.searchParams.get('size')) || 24));

  const categories = new Map();
  const tagMap = new Map();
  for (const image of images) {
    const key = image.category || '未分类';
    categories.set(key, (categories.get(key) || 0) + 1);
    for (const item of image.tags || []) {
      tagMap.set(item, (tagMap.get(item) || 0) + 1);
    }
  }

  let list = [...images];
  if (category && category !== '全部') {
    list = list.filter((item) => (item.category || '未分类') === category);
  }
  if (tag) {
    list = list.filter((item) => (item.tags || []).some((t) => String(t).toLowerCase() === tag));
  }
  if (q) {
    list = list.filter((item) =>
      `${item.title} ${item.from} ${item.category} ${item.author} ${(item.tags || []).join(' ')}`
        .toLowerCase()
        .includes(q)
    );
  }
  list.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const total = list.length;

  return json({
    code: 200,
    data: {
      items: list.slice((page - 1) * size, page * size).map(publicImage),
      total,
      page,
      size,
      categories: [...categories.entries()]
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count),
      tags: [...tagMap.entries()]
        .map(([name, count]) => ({ name, count }))
        .sort((a, b) => b.count - a.count)
        .slice(0, 24),
    },
  });
}

/* ---------------- 后台：图源与图库 ---------------- */

export async function adminProviderList(request, env) {
  const providers = await getProviders(env);
  const settings = await getSettings(env);
  const images = await getImages(env);
  return json({
    code: 200,
    data: {
      providers,
      customGalleryEnabled: settings.customGalleryEnabled,
      imageCount: images.length,
    },
  });
}

export async function adminProviderSave(request, env) {
  const body = await readJson(request);
  if (!body || !Array.isArray(body.providers)) return fail('providers 必须是数组', 400);
  const ids = new Set();
  for (const item of body.providers) {
    const id = String(item.id || '').trim();
    if (!id) return fail('图源 ID 不能为空', 400);
    if (ids.has(id)) return fail(`图源 ID 重复：${id}`, 400);
    ids.add(id);
  }
  const providers = await saveProviders(env, body.providers);
  return json({ code: 200, data: { providers } });
}

export async function adminImageList(request, env) {
  const url = new URL(request.url);
  const q = (url.searchParams.get('q') || '').trim().toLowerCase();
  const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
  const size = Math.min(100, Math.max(1, Number(url.searchParams.get('size')) || 24));

  let images = await getImages(env);
  if (q) {
    images = images.filter((item) =>
      `${item.title} ${item.url} ${item.from} ${item.category} ${item.author} ${(item.tags || []).join(' ')}`
        .toLowerCase()
        .includes(q)
    );
  }
  images = [...images].sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
  const total = images.length;
  return json({
    code: 200,
    data: { items: images.slice((page - 1) * size, page * size), total, page, size },
  });
}

export async function adminImageCreate(request, env) {
  const body = await readJson(request);
  if (!body) return fail('请求体必须是 JSON', 400);
  let image;
  try {
    image = normalizeImage(body);
  } catch (err) {
    return fail(err.message, 400);
  }
  const list = [...(await getImages(env))];
  list.unshift(image);
  await saveImages(env, list);
  return json({ code: 200, data: image });
}

export async function adminImageUpdate(request, env, id) {
  const body = await readJson(request);
  if (!body) return fail('请求体必须是 JSON', 400);
  const list = [...(await getImages(env))];
  const index = list.findIndex((item) => item.id === id);
  if (index < 0) return fail('图片不存在', 404);
  try {
    list[index] = normalizeImage({ ...list[index], ...body, id });
  } catch (err) {
    return fail(err.message, 400);
  }
  await saveImages(env, list);
  return json({ code: 200, data: list[index] });
}

export async function adminImageDelete(request, env, id) {
  const list = await getImages(env);
  const next = list.filter((item) => item.id !== id);
  if (next.length === list.length) return fail('图片不存在', 404);
  await saveImages(env, next);
  return json({ code: 200, data: { deleted: 1 } });
}

export async function adminImageBulk(request, env) {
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
          return { url: parts[0], title: parts[1] || '', from: parts[2] || '' };
        });

  if (!rawItems.length) return fail('没有可导入的内容', 400);
  if (rawItems.length > 500) return fail('单次最多导入 500 张', 400);

  const list = [...(await getImages(env))];
  let added = 0;
  let skipped = 0;
  for (const item of rawItems) {
    try {
      list.unshift(normalizeImage(item));
      added += 1;
    } catch {
      skipped += 1;
    }
  }
  await saveImages(env, list);
  return json({ code: 200, data: { added, skipped, total: list.length } });
}
