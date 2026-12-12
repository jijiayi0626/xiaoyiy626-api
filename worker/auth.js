import {
  appSecret,
  bearerToken,
  fail,
  json,
  readJson,
  signToken,
  verifyToken,
} from './http.js';
import {
  PLANS,
  effectivePlanId,
  getApiKeys,
  getPlans,
  getRedeemCodes,
  getUsers,
  planOf,
  publicApiKey,
  publicUser,
  saveApiKeys,
  saveRedeemCodes,
  saveUsers,
} from './store.js';
import { consumeQuota, getQuota } from './usage.js';

const USER_TOKEN_TTL = 7 * 24 * 60 * 60 * 1000;
const PBKDF2_ITERATIONS = 10000;
const USERNAME_RE = /^[a-zA-Z0-9_\u4e00-\u9fa5]{3,20}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/* ---------------- 密码与会话 ---------------- */

function toHex(bytes) {
  return Array.from(new Uint8Array(bytes))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function fromHex(hex) {
  const clean = String(hex || '');
  const bytes = new Uint8Array(Math.floor(clean.length / 2));
  for (let i = 0; i < bytes.length; i += 1) {
    bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
  }
  return bytes;
}

function randomHex(size = 16) {
  return toHex(crypto.getRandomValues(new Uint8Array(size)));
}

function safeEqual(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i += 1) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

async function hashPassword(password) {
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt, iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    material,
    256
  );
  return { salt: toHex(salt), hash: toHex(new Uint8Array(bits)) };
}

async function verifyPassword(password, record) {
  if (!record?.salt || !record?.hash) return false;
  const material = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(password),
    'PBKDF2',
    false,
    ['deriveBits']
  );
  const bits = await crypto.subtle.deriveBits(
    { name: 'PBKDF2', salt: fromHex(record.salt), iterations: PBKDF2_ITERATIONS, hash: 'SHA-256' },
    material,
    256
  );
  return safeEqual(toHex(new Uint8Array(bits)), record.hash);
}

async function sha256Hex(text) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return toHex(new Uint8Array(digest));
}

function userSecret(env) {
  const secret = appSecret(env);
  return secret ? `${secret}|user-v1` : '';
}

export async function signUserToken(env, user) {
  const secret = userSecret(env);
  if (!secret) throw new Error('未配置 ADMIN_SECRET，用户系统不可用');
  return signToken(secret, { typ: 'user', uid: user.id }, USER_TOKEN_TTL);
}

export async function requireUser(request, env) {
  const secret = userSecret(env);
  if (!secret) return { error: fail('用户系统未启用：请先配置 ADMIN_SECRET', 503) };
  const payload = await verifyToken(bearerToken(request), secret);
  if (!payload || payload.typ !== 'user' || !payload.uid) {
    return { error: fail('请先登录', 401) };
  }
  const users = await getUsers(env);
  const user = users.find((item) => item.id === payload.uid);
  if (!user) return { error: fail('账号不存在', 401) };
  if ((user.status || 'active') !== 'active') return { error: fail('账号已被停用', 403) };
  return { user, users };
}

export function planDetails(user) {
  const effective = effectivePlanId(user);
  const plan = planOf(effective);
  const stored = PLANS[user?.plan] ? user.plan : 'free';
  return {
    id: plan.id,
    name: plan.name,
    price: plan.price,
    period: plan.period,
    dayLimit: plan.dayLimit,
    minuteLimit: plan.minuteLimit,
    keyLimit: plan.keyLimit,
    features: plan.features,
    storedPlan: stored,
    storedPlanName: planOf(stored).name,
    expiresAt: user?.planExpiresAt || null,
    expired: stored !== 'free' && effective === 'free',
  };
}

/* ---------------- 注册 / 登录 ---------------- */

export async function handleAuthRegister(request, env) {
  const body = await readJson(request);
  if (!body) return fail('请求体必须是 JSON', 400);

  const username = String(body.username || '').trim();
  const email = String(body.email || '').trim();
  const password = String(body.password || '');

  if (!USERNAME_RE.test(username)) {
    return fail('用户名需为 3-20 位中文、字母、数字或下划线', 400);
  }
  if (email && (!EMAIL_RE.test(email) || email.length > 120)) {
    return fail('邮箱格式不正确', 400);
  }
  if (password.length < 8 || password.length > 64) {
    return fail('密码长度需为 8-64 位', 400);
  }

  const users = [...(await getUsers(env))];
  const lower = username.toLowerCase();
  if (users.some((item) => String(item.username).toLowerCase() === lower)) {
    return fail('用户名已被占用', 409);
  }
  if (email && users.some((item) => String(item.email || '').toLowerCase() === email.toLowerCase())) {
    return fail('邮箱已被注册', 409);
  }

  const { salt, hash } = await hashPassword(password);
  const user = {
    id: crypto.randomUUID(),
    username,
    email,
    password: { salt, hash },
    plan: 'free',
    planExpiresAt: null,
    status: 'active',
    createdAt: new Date().toISOString(),
    lastLoginAt: new Date().toISOString(),
  };
  users.push(user);
  await saveUsers(env, users);

  const token = await signUserToken(env, user);
  return json({
    code: 200,
    data: { token, expiresIn: USER_TOKEN_TTL / 1000, user: publicUser(user), plan: planDetails(user) },
  });
}

export async function handleAuthLogin(request, env) {
  const body = await readJson(request);
  if (!body) return fail('请求体必须是 JSON', 400);

  const account = String(body.account || body.username || body.email || '').trim();
  const password = String(body.password || '');
  if (!account || !password) return fail('请输入账号与密码', 400);

  const users = [...(await getUsers(env))];
  const lower = account.toLowerCase();
  const index = users.findIndex(
    (item) =>
      String(item.username).toLowerCase() === lower ||
      (item.email && String(item.email).toLowerCase() === lower)
  );
  if (index < 0) return fail('账号或密码错误', 401);
  const found = users[index];
  if ((found.status || 'active') !== 'active') return fail('账号已被停用', 403);

  const ok = await verifyPassword(password, found.password);
  if (!ok) return fail('账号或密码错误', 401);

  const user = { ...found, lastLoginAt: new Date().toISOString() };
  users[index] = user;
  await saveUsers(env, users);

  const token = await signUserToken(env, user);
  return json({
    code: 200,
    data: { token, expiresIn: USER_TOKEN_TTL / 1000, user: publicUser(user), plan: planDetails(user) },
  });
}

export async function handleAuthMe(request, env) {
  const auth = await requireUser(request, env);
  if (auth.error) return auth.error;
  return json({
    code: 200,
    data: { user: publicUser(auth.user), plan: planDetails(auth.user) },
  });
}

export async function handlePlans() {
  return json({
    code: 200,
    data: {
      plans: getPlans().map((plan) => ({
        ...plan,
        recommended: plan.id === 'basic',
      })),
    },
  });
}

/* ---------------- 控制台 ---------------- */

function activeKeysOf(keys, userId) {
  return keys.filter((item) => item.userId === userId && !item.revoked);
}

export async function handleAccountOverview(request, env) {
  const auth = await requireUser(request, env);
  if (auth.error) return auth.error;

  const plan = planDetails(auth.user);
  const keys = (await getApiKeys(env))
    .filter((item) => item.userId === auth.user.id)
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));

  const items = await Promise.all(
    keys.map(async (record) => ({
      ...publicApiKey(record),
      usage: await getQuota(env, record.id, { dayLimit: plan.dayLimit, minuteLimit: plan.minuteLimit }),
    }))
  );

  return json({
    code: 200,
    data: {
      user: publicUser(auth.user),
      plan,
      keys: items,
      stats: {
        keyCount: items.filter((item) => !item.revoked).length,
        todayCalls: items.reduce((sum, item) => sum + (item.revoked ? 0 : item.usage?.dayCount || 0), 0),
      },
    },
  });
}

export async function handleAccountKeyCreate(request, env) {
  const auth = await requireUser(request, env);
  if (auth.error) return auth.error;

  const plan = planDetails(auth.user);
  const keys = [...(await getApiKeys(env))];
  const active = activeKeysOf(keys, auth.user.id);
  if (active.length >= plan.keyLimit) {
    return fail(`当前套餐最多创建 ${plan.keyLimit} 个 API Key，请先撤销旧 Key 或升级套餐`, 400);
  }

  const body = (await readJson(request)) || {};
  const name = String(body.name || '').trim().slice(0, 30) || `默认 Key ${active.length + 1}`;
  const raw = `xy_${randomHex(20)}`;
  const record = {
    id: crypto.randomUUID(),
    userId: auth.user.id,
    name,
    prefix: raw.slice(0, 10),
    hash: await sha256Hex(raw),
    createdAt: new Date().toISOString(),
    revoked: false,
    revokedAt: null,
  };
  keys.push(record);
  await saveApiKeys(env, keys);

  return json({ code: 200, data: { key: raw, record: publicApiKey(record) } });
}

export async function handleAccountKeyRevoke(request, env, id) {
  const auth = await requireUser(request, env);
  if (auth.error) return auth.error;

  const keys = [...(await getApiKeys(env))];
  const index = keys.findIndex((item) => item.id === id && item.userId === auth.user.id);
  if (index < 0) return fail('API Key 不存在', 404);
  if (keys[index].revoked) return json({ code: 200, data: publicApiKey(keys[index]) });

  const record = { ...keys[index], revoked: true, revokedAt: new Date().toISOString() };
  keys[index] = record;
  await saveApiKeys(env, keys);
  return json({ code: 200, data: publicApiKey(record) });
}

function makeRedeemCode() {
  const pick = () =>
    Array.from(crypto.getRandomValues(new Uint8Array(4)))
      .map((byte) => CODE_ALPHABET[byte % CODE_ALPHABET.length])
      .join('');
  return `XY-${pick()}-${pick()}-${pick()}`;
}

export async function handleAccountRedeem(request, env) {
  const auth = await requireUser(request, env);
  if (auth.error) return auth.error;

  const body = await readJson(request);
  const code = String(body?.code || '').trim().toUpperCase();
  if (!code) return fail('请输入兑换码', 400);

  const codes = [...(await getRedeemCodes(env))];
  const codeIndex = codes.findIndex((item) => String(item.code).toUpperCase() === code);
  if (codeIndex < 0) return fail('兑换码不存在', 404);
  if (codes[codeIndex].used) return fail('兑换码已被使用', 400);

  const plan = planOf(codes[codeIndex].plan);
  const now = Date.now();
  const currentExpiry = auth.user.planExpiresAt ? new Date(auth.user.planExpiresAt).getTime() : 0;
  const base = auth.user.plan === plan.id && currentExpiry > now ? currentExpiry : now;
  const expiresAt = new Date(base + Math.max(1, Number(codes[codeIndex].days) || 30) * 86400000).toISOString();

  const record = {
    ...codes[codeIndex],
    used: true,
    usedBy: auth.user.id,
    usedByUsername: auth.user.username,
    usedAt: new Date().toISOString(),
  };
  codes[codeIndex] = record;
  await saveRedeemCodes(env, codes);

  const users = [...auth.users];
  const userIndex = users.findIndex((item) => item.id === auth.user.id);
  const updated = { ...auth.user, plan: plan.id, planExpiresAt: expiresAt };
  if (userIndex >= 0) users[userIndex] = updated;
  await saveUsers(env, users);

  return json({
    code: 200,
    data: {
      plan: planDetails(updated),
      code: record.code,
      days: record.days,
    },
  });
}

/* ---------------- API Key 校验与限流 ---------------- */

export async function requireApiKey(request, env) {
  const bypassToken = String(env.UPSTREAM_BYPASS_TOKEN || '').trim();
  const presentedToken = String(request.headers.get('X-Upstream-Token') || '').trim();
  if (bypassToken && presentedToken === bypassToken) {
    const plan = planDetails({ plan: 'pro', planExpiresAt: null });
    return {
      record: { id: 'upstream-node', name: '上游节点', prefix: 'upstream' },
      user: { id: 'upstream-node', username: 'upstream-node', plan: 'pro', planExpiresAt: null },
      plan,
      quota: { dayCount: 0, minuteCount: 0, allowed: true },
      headers: {
        'X-RateLimit-Limit-Day': String(plan.dayLimit),
        'X-RateLimit-Limit-Minute': String(plan.minuteLimit),
        'X-RateLimit-Remaining-Day': String(plan.dayLimit),
        'X-Plan': plan.id,
        'X-Upstream-Auth': '1',
      },
      upstream: true,
    };
  }

  const url = new URL(request.url);
  const raw = String(
    request.headers.get('X-Api-Key') || bearerToken(request) || url.searchParams.get('key') || ''
  ).trim();

  if (!raw) {
    return {
      error: fail('缺少 API Key，请在控制台创建后通过 Authorization: Bearer <key> 或 ?key= 传入', 401),
    };
  }
  if (!raw.startsWith('xy_')) return { error: fail('API Key 格式不正确', 401) };

  const hash = await sha256Hex(raw);
  const keys = await getApiKeys(env);
  const record = keys.find((item) => item.hash === hash);
  if (!record || record.revoked) return { error: fail('API Key 无效或已撤销', 401) };

  const users = await getUsers(env);
  const user = users.find((item) => item.id === record.userId);
  if (!user) return { error: fail('API Key 所属账号不存在', 401) };
  if ((user.status || 'active') !== 'active') return { error: fail('账号已被停用', 403) };

  const plan = planDetails(user);
  const limits = { dayLimit: plan.dayLimit, minuteLimit: plan.minuteLimit };
  const quota = await consumeQuota(env, record.id, limits);

  const headers = {
    'X-RateLimit-Limit-Day': String(plan.dayLimit),
    'X-RateLimit-Limit-Minute': String(plan.minuteLimit),
    'X-RateLimit-Remaining-Day': String(Math.max(0, plan.dayLimit - quota.dayCount)),
    'X-Plan': plan.id,
  };

  if (!quota.allowed) {
    const message =
      quota.reason === 'minute'
        ? '请求过于频繁，请稍后再试'
        : '今日调用额度已用完，可在控制台升级套餐';
    return {
      error: fail(message, 429, {
        ...headers,
        'Retry-After': quota.reason === 'minute' ? '60' : '3600',
      }),
      quota,
      plan,
    };
  }

  return { record, user, plan, quota, headers };
}

/* ---------------- 后台：用户 ---------------- */

export async function adminUserList(request, env) {
  const url = new URL(request.url);
  const q = (url.searchParams.get('q') || '').trim().toLowerCase();
  const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
  const size = Math.min(100, Math.max(1, Number(url.searchParams.get('size')) || 20));

  const [users, keys] = await Promise.all([getUsers(env), getApiKeys(env)]);
  let list = users;
  if (q) {
    list = list.filter((item) =>
      `${item.username} ${item.email || ''}`.toLowerCase().includes(q)
    );
  }
  list = [...list].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const total = list.length;
  const items = list.slice((page - 1) * size, page * size).map((item) => ({
    ...publicUser(item),
    planName: planOf(effectivePlanId(item)).name,
    keyCount: activeKeysOf(keys, item.id).length,
  }));

  return json({ code: 200, data: { items, total, page, size } });
}

export async function adminUserUpdate(request, env, id) {
  const body = await readJson(request);
  if (!body) return fail('请求体必须是 JSON', 400);

  const users = [...(await getUsers(env))];
  const index = users.findIndex((item) => item.id === id);
  if (index < 0) return fail('用户不存在', 404);

  const user = { ...users[index] };
  if (body.plan !== undefined) {
    if (!PLANS[body.plan]) return fail('套餐不存在', 400);
    user.plan = body.plan;
    if (body.plan === 'free') user.planExpiresAt = null;
    else if (body.planExpiresAt === undefined) user.planExpiresAt = null;
  }
  if (body.planExpiresAt !== undefined) {
    user.planExpiresAt = body.planExpiresAt ? new Date(body.planExpiresAt).toISOString() : null;
  }
  if (body.status !== undefined) {
    user.status = body.status === 'disabled' ? 'disabled' : 'active';
  }
  if (body.password) {
    const password = String(body.password);
    if (password.length < 8 || password.length > 64) return fail('密码长度需为 8-64 位', 400);
    user.password = await hashPassword(password);
  }

  users[index] = user;
  await saveUsers(env, users);
  return json({
    code: 200,
    data: { ...publicUser(user), planName: planOf(effectivePlanId(user)).name },
  });
}

/* ---------------- 后台：API Key ---------------- */

export async function adminKeyList(request, env) {
  const url = new URL(request.url);
  const q = (url.searchParams.get('q') || '').trim().toLowerCase();
  const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
  const size = Math.min(100, Math.max(1, Number(url.searchParams.get('size')) || 20));

  const [keys, users] = await Promise.all([getApiKeys(env), getUsers(env)]);
  const userMap = new Map(users.map((item) => [item.id, item]));
  let list = keys;
  if (q) {
    list = list.filter((item) => {
      const user = userMap.get(item.userId);
      return `${item.name} ${item.prefix} ${user?.username || ''} ${user?.email || ''}`
        .toLowerCase()
        .includes(q);
    });
  }
  list = [...list].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const total = list.length;
  const items = list.slice((page - 1) * size, page * size).map((item) => {
    const user = userMap.get(item.userId);
    return {
      ...publicApiKey(item),
      username: user?.username || '已删除用户',
      plan: user ? planOf(effectivePlanId(user)).name : '-',
    };
  });

  return json({ code: 200, data: { items, total, page, size } });
}

export async function adminKeyRevoke(request, env, id) {
  const keys = [...(await getApiKeys(env))];
  const index = keys.findIndex((item) => item.id === id);
  if (index < 0) return fail('API Key 不存在', 404);
  const record = { ...keys[index], revoked: true, revokedAt: new Date().toISOString() };
  keys[index] = record;
  await saveApiKeys(env, keys);
  return json({ code: 200, data: publicApiKey(record) });
}

/* ---------------- 后台：兑换码 ---------------- */

export async function adminCodeList(request, env) {
  const url = new URL(request.url);
  const status = url.searchParams.get('status') || '';
  const page = Math.max(1, Number(url.searchParams.get('page')) || 1);
  const size = Math.min(100, Math.max(1, Number(url.searchParams.get('size')) || 20));

  let list = await getRedeemCodes(env);
  if (status === 'unused') list = list.filter((item) => !item.used);
  if (status === 'used') list = list.filter((item) => item.used);
  list = [...list].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
  const total = list.length;
  return json({
    code: 200,
    data: {
      items: list.slice((page - 1) * size, page * size).map((item) => ({
        ...item,
        planName: planOf(item.plan).name,
      })),
      total,
      page,
      size,
    },
  });
}

export async function adminCodeCreate(request, env) {
  const body = await readJson(request);
  if (!body) return fail('请求体必须是 JSON', 400);

  const planId = String(body.plan || 'basic');
  if (!PLANS[planId] || planId === 'free') return fail('套餐必须是 basic 或 pro', 400);
  const days = Math.min(3650, Math.max(1, Number(body.days) || 30));
  const count = Math.min(50, Math.max(1, Number(body.count) || 1));

  const codes = await getRedeemCodes(env);
  const existing = new Set(codes.map((item) => item.code));
  const created = [];
  for (let i = 0; i < count; i += 1) {
    let code = makeRedeemCode();
    while (existing.has(code)) code = makeRedeemCode();
    existing.add(code);
    const record = {
      id: crypto.randomUUID(),
      code,
      plan: planId,
      days,
      used: false,
      usedBy: null,
      usedByUsername: '',
      usedAt: null,
      createdAt: new Date().toISOString(),
    };
    codes.unshift(record);
    created.push({ ...record, planName: planOf(planId).name });
  }
  await saveRedeemCodes(env, codes);
  return json({ code: 200, data: { items: created, total: codes.length } });
}

export async function adminCodeDelete(request, env, id) {
  const codes = await getRedeemCodes(env);
  const next = codes.filter((item) => item.id !== id);
  if (next.length === codes.length) return fail('兑换码不存在', 404);
  await saveRedeemCodes(env, next);
  return json({ code: 200, data: { deleted: 1 } });
}
