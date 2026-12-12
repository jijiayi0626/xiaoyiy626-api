/**
 * API Key 用量与限流。
 *
 * 生产环境使用 Durable Object（每个 Key 一个实例）做原子计数；
 * 未绑定 USAGE 时退回当前 isolate 的内存计数，方便本地开发。
 */

const LOCAL = new Map();
const TZ_OFFSET = 8 * 60 * 60 * 1000;

function emptyGlobal() {
  return {
    day: todayKey(),
    dayCount: 0,
    minute: currentMinute(),
    minuteCount: 0,
    total: 0,
    endpoints: {},
    lastAt: '',
  };
}

let GLOBAL_LOCAL = emptyGlobal();

function refreshGlobal(counter) {
  const next = counter && typeof counter === 'object' ? counter : emptyGlobal();
  if (next.day !== todayKey()) {
    return emptyGlobal();
  }
  if (next.minute !== currentMinute()) {
    next.minute = currentMinute();
    next.minuteCount = 0;
  }
  if (!next.endpoints || typeof next.endpoints !== 'object') next.endpoints = {};
  return next;
}

function todayKey() {
  return new Date(Date.now() + TZ_OFFSET).toISOString().slice(0, 10);
}

function currentMinute() {
  return Math.floor(Date.now() / 60000);
}

export function estimateUsage(counter = {}) {
  const counts = counter.endpoints || {};
  const n = (name) => Number(counts[name]) || 0;
  const requests = Number(counter.dayCount) || 0;
  return {
    workerRequests: requests,
    kvReads:
      n('wallpaper') * 3 +
      n('quote') * 1 +
      n('hitokoto') * 2 +
      n('images') * 1 +
      n('ai') * 2 +
      n('account') * 2 +
      n('admin') * 3 +
      n('other') * 1,
    doRequests: requests + n('wallpaper'),
  };
}

export async function recordGlobal(env, endpoint) {
  const name = String(endpoint || 'other').slice(0, 30);
  if (env.USAGE) {
    try {
      const stub = env.USAGE.get(env.USAGE.idFromName('__global_usage__'));
      await stub.fetch('https://usage.internal/global', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: name }),
      });
      return;
    } catch (err) {
      console.error('DO global usage failed:', err);
    }
  }

  GLOBAL_LOCAL = refreshGlobal(GLOBAL_LOCAL);
  GLOBAL_LOCAL.dayCount += 1;
  GLOBAL_LOCAL.minuteCount += 1;
  GLOBAL_LOCAL.total += 1;
  GLOBAL_LOCAL.endpoints[name] = (GLOBAL_LOCAL.endpoints[name] || 0) + 1;
  GLOBAL_LOCAL.lastAt = new Date().toISOString();
}

export async function getGlobalUsage(env) {
  if (env.USAGE) {
    try {
      const stub = env.USAGE.get(env.USAGE.idFromName('__global_usage__'));
      const res = await stub.fetch('https://usage.internal/global-usage');
      if (res.ok) return await res.json();
    } catch (err) {
      console.error('DO global usage read failed:', err);
    }
  }
  GLOBAL_LOCAL = refreshGlobal(GLOBAL_LOCAL);
  return { ...GLOBAL_LOCAL, endpoints: { ...GLOBAL_LOCAL.endpoints } };
}

function emptyCounter() {
  return { day: todayKey(), dayCount: 0, minute: currentMinute(), minuteCount: 0 };
}

function denied(reason, counter, dayLimit, minuteLimit) {
  return {
    allowed: false,
    reason,
    day: counter.day,
    dayCount: counter.dayCount,
    minuteCount: counter.minuteCount,
    dayLimit,
    minuteLimit,
  };
}

export function consumeLocal(keyId, dayLimit, minuteLimit) {
  const day = todayKey();
  const minute = currentMinute();
  let counter = LOCAL.get(keyId);
  if (!counter || counter.day !== day) counter = emptyCounter();

  if (counter.minute !== minute) {
    counter.minute = minute;
    counter.minuteCount = 0;
  }

  if (counter.dayCount >= dayLimit) {
    LOCAL.set(keyId, counter);
    return denied('day', counter, dayLimit, minuteLimit);
  }
  if (counter.minuteCount >= minuteLimit) {
    LOCAL.set(keyId, counter);
    return denied('minute', counter, dayLimit, minuteLimit);
  }

  counter.dayCount += 1;
  counter.minuteCount += 1;
  LOCAL.set(keyId, counter);
  return {
    allowed: true,
    reason: '',
    day: counter.day,
    dayCount: counter.dayCount,
    minuteCount: counter.minuteCount,
    dayLimit,
    minuteLimit,
  };
}

function readLocal(keyId) {
  const day = todayKey();
  const minute = currentMinute();
  let counter = LOCAL.get(keyId);
  if (!counter || counter.day !== day) counter = emptyCounter();
  if (counter.minute !== minute) counter.minuteCount = 0;
  return counter;
}

export async function consumeQuota(env, keyId, limits) {
  const dayLimit = Math.max(1, Number(limits.dayLimit) || 1);
  const minuteLimit = Math.max(1, Number(limits.minuteLimit) || 1);

  if (env.USAGE) {
    try {
      const stub = env.USAGE.get(env.USAGE.idFromName(keyId));
      const res = await stub.fetch('https://usage.internal/consume', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dayLimit, minuteLimit }),
      });
      if (res.ok) return await res.json();
    } catch (err) {
      console.error('DO usage consume failed:', err);
    }
  }

  return consumeLocal(keyId, dayLimit, minuteLimit);
}

export async function getQuota(env, keyId, limits) {
  const dayLimit = Math.max(1, Number(limits.dayLimit) || 1);
  const minuteLimit = Math.max(1, Number(limits.minuteLimit) || 1);

  if (env.USAGE) {
    try {
      const stub = env.USAGE.get(env.USAGE.idFromName(keyId));
      const res = await stub.fetch('https://usage.internal/usage', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ dayLimit, minuteLimit }),
      });
      if (res.ok) return await res.json();
    } catch (err) {
      console.error('DO usage read failed:', err);
    }
  }

  const counter = readLocal(keyId);
  return {
    day: counter.day,
    dayCount: counter.dayCount,
    minuteCount: counter.minuteCount,
    dayLimit,
    minuteLimit,
  };
}

export class UsageCounter {
  constructor(state) {
    this.state = state;
  }

  async read(defaults) {
    let counter = await this.state.storage.get('counter');
    if (!counter) counter = emptyCounter();
    if (counter.day !== todayKey()) {
      counter = emptyCounter();
    }
    if (counter.minute !== currentMinute()) {
      counter.minute = currentMinute();
      counter.minuteCount = 0;
    }
    return { ...counter, ...defaults };
  }

  async fetch(request) {
    const url = new URL(request.url);
    const action = url.pathname.replace(/^\/+/, '');
    let body = {};
    try {
      body = (await request.json()) || {};
    } catch {
      body = {};
    }
    const dayLimit = Math.max(1, Number(body.dayLimit) || 1);
    const minuteLimit = Math.max(1, Number(body.minuteLimit) || 1);

    if (action === 'global') {
      const counter = refreshGlobal(await this.state.storage.get('global'));
      const name = String(body.endpoint || 'other').slice(0, 30);
      counter.dayCount += 1;
      counter.minuteCount += 1;
      counter.total += 1;
      counter.endpoints[name] = (counter.endpoints[name] || 0) + 1;
      counter.lastAt = new Date().toISOString();
      await this.state.storage.put('global', counter);
      return Response.json({ ok: true });
    }

    if (action === 'global-usage') {
      const counter = refreshGlobal(await this.state.storage.get('global'));
      return Response.json({ ...counter, endpoints: { ...counter.endpoints } });
    }

    if (action === 'consume') {
      const counter = await this.read({ dayLimit, minuteLimit });
      if (counter.dayCount >= dayLimit) {
        return Response.json(denied('day', counter, dayLimit, minuteLimit));
      }
      if (counter.minuteCount >= minuteLimit) {
        return Response.json(denied('minute', counter, dayLimit, minuteLimit));
      }
      counter.dayCount += 1;
      counter.minuteCount += 1;
      await this.state.storage.put('counter', {
        day: counter.day,
        dayCount: counter.dayCount,
        minute: counter.minute,
        minuteCount: counter.minuteCount,
      });
      return Response.json({
        allowed: true,
        reason: '',
        day: counter.day,
        dayCount: counter.dayCount,
        minuteCount: counter.minuteCount,
        dayLimit,
        minuteLimit,
      });
    }

    if (action === 'usage') {
      const counter = await this.read({ dayLimit, minuteLimit });
      return Response.json({
        day: counter.day,
        dayCount: counter.dayCount,
        minuteCount: counter.minuteCount,
        dayLimit,
        minuteLimit,
      });
    }

    if (action === 'reset') {
      await this.state.storage.put('counter', emptyCounter());
      return Response.json({ ok: true });
    }

    return Response.json({ error: 'not found' }, { status: 404 });
  }
}
