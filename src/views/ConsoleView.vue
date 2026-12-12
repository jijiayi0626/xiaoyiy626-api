<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { copyToClipboard } from '../lib/utils';

const TOKEN_KEY = 'user_token';
const token = ref(localStorage.getItem(TOKEN_KEY) || '');
const mode = ref('login');
const form = reactive({ account: '', username: '', email: '', password: '' });
const busy = ref(Boolean(token.value));
const error = ref('');
const notice = ref('');
const overview = ref(null);
const newKeyName = ref('');
const createdKey = ref(null);
const redeemCode = ref('');
const copied = ref('');
let noticeTimer = null;

const loggedIn = computed(() => Boolean(token.value));
const plan = computed(() => overview.value?.plan || null);
const user = computed(() => overview.value?.user || null);
const keys = computed(() => overview.value?.keys || []);

function flash(text) {
  notice.value = text;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => {
    notice.value = '';
  }, 4000);
}

function setError(err) {
  error.value = err.message || String(err);
  setTimeout(() => {
    error.value = '';
  }, 5000);
}

async function api(path, options = {}) {
  const headers = { ...(options.headers || {}), Authorization: `Bearer ${token.value}` };
  if (options.body) headers['Content-Type'] = 'application/json';
  const res = await fetch(path, { ...options, headers });
  const payload = await res.json().catch(() => ({}));
  if (res.status === 401) {
    logout(false);
    throw new Error(payload.message || '登录已过期，请重新登录');
  }
  if (!res.ok) throw new Error(payload.message || `请求失败（${res.status}）`);
  return payload.data ?? payload;
}

async function loadOverview() {
  overview.value = await api('/api/account/overview');
}

async function submitAuth() {
  if (busy.value) return;
  busy.value = true;
  error.value = '';
  try {
    const body =
      mode.value === 'login'
        ? { account: form.account, password: form.password }
        : { username: form.username, email: form.email, password: form.password };
    const res = await fetch(`/api/auth/${mode.value === 'login' ? 'login' : 'register'}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(payload.message || '操作失败');
    token.value = payload.data.token;
    localStorage.setItem(TOKEN_KEY, token.value);
    form.password = '';
    await loadOverview();
    flash(mode.value === 'login' ? '登录成功' : '注册成功，已创建免费套餐账号');
  } catch (err) {
    setError(err);
  } finally {
    busy.value = false;
  }
}

function logout(withNotice = true) {
  token.value = '';
  localStorage.removeItem(TOKEN_KEY);
  overview.value = null;
  createdKey.value = null;
  if (withNotice) flash('已退出登录');
}

async function createKey() {
  if (busy.value) return;
  busy.value = true;
  error.value = '';
  try {
    const data = await api('/api/account/keys', {
      method: 'POST',
      body: JSON.stringify({ name: newKeyName.value }),
    });
    createdKey.value = data;
    newKeyName.value = '';
    await loadOverview();
    flash('API Key 已创建');
  } catch (err) {
    setError(err);
  } finally {
    busy.value = false;
  }
}

async function revokeKey(item) {
  if (!window.confirm(`撤销 API Key「${item.name}」？撤销后立即失效且不可恢复。`)) return;
  busy.value = true;
  try {
    await api(`/api/account/keys/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
    await loadOverview();
    flash('API Key 已撤销');
  } catch (err) {
    setError(err);
  } finally {
    busy.value = false;
  }
}

async function applyRedeem() {
  if (busy.value || !redeemCode.value.trim()) return;
  busy.value = true;
  error.value = '';
  try {
    const data = await api('/api/account/redeem', {
      method: 'POST',
      body: JSON.stringify({ code: redeemCode.value }),
    });
    redeemCode.value = '';
    await loadOverview();
    flash(`兑换成功：${data.plan.name}，有效期至 ${formatDate(data.plan.expiresAt)}`);
  } catch (err) {
    setError(err);
  } finally {
    busy.value = false;
  }
}

async function copyValue(value, label) {
  const ok = await copyToClipboard(value);
  if (!ok) return;
  copied.value = label;
  setTimeout(() => {
    copied.value = '';
  }, 1800);
}

function formatDate(value) {
  if (!value) return '永久';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleDateString('zh-CN');
}

function usagePercent(item) {
  if (!plan.value || !item.usage) return 0;
  return Math.min(100, Math.round((item.usage.dayCount / plan.value.dayLimit) * 100));
}

onMounted(async () => {
  if (!token.value) return;
  busy.value = true;
  try {
    await loadOverview();
  } catch (err) {
    if (token.value) setError(err);
  } finally {
    busy.value = false;
  }
});
</script>

<template>
  <div class="container">
    <header class="page-header">
      <span class="header-badge">Developer Console</span>
      <h1>开发者控制台</h1>
      <p>注册账号、创建 API Key、查看今日用量、兑换套餐</p>
    </header>

    <div v-if="notice" class="notice">
      <div class="notice-title">操作成功</div>
      <p style="color: var(--muted); font-size: 0.84rem;">{{ notice }}</p>
    </div>
    <div v-if="error" class="notice error">
      <div class="notice-title">操作失败</div>
      <p style="color: var(--muted); font-size: 0.84rem;">{{ error }}</p>
    </div>

    <!-- 未登录 -->
    <div v-if="!loggedIn" class="auth-layout">
      <section class="panel auth-intro">
        <span class="auth-kicker">xiaoyiy626 API</span>
        <h2>一个 Key，接入精选壁纸轮换</h2>
        <p>
          注册后即可获得免费套餐额度，创建 API Key 后可直接调用随机壁纸、今日一图、
          分类列表与桌面 / 锁屏配对接口。
        </p>
        <ul class="auth-points">
          <li>免费套餐每日 100 次调用</li>
          <li>控制台实时查看每个 Key 的用量与限流</li>
          <li>兑换码开通基础版 / 专业版，时长可叠加</li>
          <li>图库全部来自自建或明确授权的来源</li>
        </ul>
        <div class="auth-links">
          <router-link to="/wallpaper">查看壁纸 API →</router-link>
          <router-link to="/pricing">了解套餐 →</router-link>
        </div>
      </section>

      <section class="panel auth-panel">
        <div class="tab-buttons">
          <button class="tab-btn" :class="{ active: mode === 'login' }" @click="mode = 'login'">登录</button>
          <button class="tab-btn" :class="{ active: mode === 'register' }" @click="mode = 'register'">注册</button>
        </div>

        <template v-if="mode === 'login'">
          <div class="form-group">
            <label class="form-label">用户名或邮箱</label>
            <input v-model="form.account" class="form-input" placeholder="请输入用户名或邮箱" @keydown.enter="submitAuth" />
          </div>
        </template>
        <template v-else>
          <div class="form-group">
            <label class="form-label">用户名 <span class="required-marker">(必填)</span></label>
            <input v-model="form.username" class="form-input" placeholder="3-20 位中文、字母、数字或下划线" />
          </div>
          <div class="form-group">
            <label class="form-label">邮箱 <span class="muted" style="font-weight: 400;">(可选)</span></label>
            <input v-model="form.email" class="form-input" placeholder="用于登录与联系" />
          </div>
        </template>

        <div class="form-group">
          <label class="form-label">密码 <span class="required-marker">(必填)</span></label>
          <input
            v-model="form.password"
            type="password"
            class="form-input"
            placeholder="至少 8 位"
            @keydown.enter="submitAuth"
          />
        </div>

        <button class="btn" style="width: 100%;" :disabled="busy" @click="submitAuth">
          <span v-if="busy" class="loading"></span>
          {{ busy ? '处理中…' : mode === 'login' ? '登录控制台' : '注册并进入' }}
        </button>

        <p class="auth-footnote">
          注册即表示同意合理使用 API，不得将图库用于违法或侵权用途。
        </p>
      </section>
    </div>

    <!-- 已登录 -->
    <div v-else-if="!overview && busy" class="panel empty-state">
      <span class="loading"></span> 正在加载控制台…
    </div>

    <template v-else-if="overview">
      <div class="console-top">
        <div class="console-user">
          <div class="console-avatar">{{ user.username.slice(0, 1).toUpperCase() }}</div>
          <div>
            <div class="console-name">{{ user.username }}</div>
            <div class="console-sub">{{ user.email || '未绑定邮箱' }} · 注册于 {{ formatDate(user.createdAt) }}</div>
          </div>
        </div>
        <div class="console-actions">
          <span class="plan-pill">{{ plan.name }}</span>
          <button class="btn btn-secondary btn-sm" @click="logout()">退出登录</button>
        </div>
      </div>

      <div class="console-stats">
        <div class="console-stat">
          <div class="stat-value">{{ plan.name }}</div>
          <div class="stat-label">当前套餐</div>
          <div class="stat-sub">{{ plan.expiresAt ? `有效期至 ${formatDate(plan.expiresAt)}` : '永久有效' }}</div>
        </div>
        <div class="console-stat">
          <div class="stat-value">{{ overview.stats.todayCalls }}</div>
          <div class="stat-label">今日调用</div>
          <div class="stat-sub">额度 {{ plan.dayLimit.toLocaleString() }} / 天</div>
        </div>
        <div class="console-stat">
          <div class="stat-value">{{ overview.stats.keyCount }} / {{ plan.keyLimit }}</div>
          <div class="stat-label">API Key</div>
          <div class="stat-sub">可用 / 上限</div>
        </div>
        <div class="console-stat">
          <div class="stat-value">{{ plan.minuteLimit }}</div>
          <div class="stat-label">每分钟上限</div>
          <div class="stat-sub">超出返回 429</div>
        </div>
      </div>

      <div v-if="createdKey" class="new-key-banner">
        <div>
          <div class="new-key-title">新的 API Key 已创建，请立即复制</div>
          <code class="new-key-value">{{ createdKey.key }}</code>
          <div class="new-key-hint">出于安全考虑，完整 Key 只显示这一次，之后只能看到前缀。</div>
        </div>
        <button class="btn btn-sm" @click="copyValue(createdKey.key, 'key')">
          {{ copied === 'key' ? '已复制' : '复制 Key' }}
        </button>
      </div>

      <div class="console-grid">
        <section class="panel">
          <h2 class="panel-title">
            <span>API Keys</span>
            <span class="muted" style="font-size: 0.72rem;">按 Key 独立计量</span>
          </h2>

          <div class="key-create">
            <input v-model="newKeyName" class="form-input" placeholder="Key 名称，如：博客壁纸" @keydown.enter="createKey" />
            <button class="btn" :disabled="busy" @click="createKey">创建</button>
          </div>

          <div v-if="!keys.length" class="empty-state">还没有 API Key，先创建一个开始调用</div>
          <div v-else class="key-list">
            <div v-for="item in keys" :key="item.id" class="key-card" :class="{ revoked: item.revoked }">
              <div class="key-head">
                <div>
                  <span class="key-name">{{ item.name }}</span>
                  <span v-if="item.revoked" class="key-badge revoked-badge">已撤销</span>
                  <span v-else class="key-badge">可用</span>
                </div>
                <button
                  v-if="!item.revoked"
                  class="btn btn-warning btn-sm"
                  :disabled="busy"
                  @click="revokeKey(item)"
                >
                  撤销
                </button>
              </div>
              <div class="key-prefix">{{ item.prefix }}••••••••••••••••</div>
              <div class="key-meta">
                <span>创建于 {{ formatDate(item.createdAt) }}</span>
                <span v-if="item.usage">今日 {{ item.usage.dayCount }} / {{ item.usage.dayLimit }} 次</span>
              </div>
              <div v-if="item.usage && !item.revoked" class="usage-bar">
                <div class="usage-fill" :style="{ width: `${usagePercent(item)}%` }"></div>
              </div>
              <div v-if="item.usage && !item.revoked" class="key-meta">
                <span>本分钟 {{ item.usage.minuteCount }} / {{ item.usage.minuteLimit }} 次</span>
                <span>剩余 {{ Math.max(0, item.usage.dayLimit - item.usage.dayCount) }} 次</span>
              </div>
            </div>
          </div>
        </section>

        <div class="console-side">
          <section class="panel">
            <h2 class="panel-title">兑换套餐</h2>
            <p class="side-desc">输入管理员发放的兑换码，立即开通或续费套餐。</p>
            <div class="key-create">
              <input v-model="redeemCode" class="form-input" placeholder="XY-XXXX-XXXX-XXXX" @keydown.enter="applyRedeem" />
              <button class="btn" :disabled="busy" @click="applyRedeem">兑换</button>
            </div>
            <router-link class="side-link" to="/pricing">查看套餐与价格 →</router-link>
          </section>

          <section class="panel" style="margin-top: 1.25rem;">
            <h2 class="panel-title">快速开始</h2>
            <p class="side-desc">用任意一个可用 Key 调用壁纸接口：</p>
            <pre class="console-code">curl -H "Authorization: Bearer xy_你的Key" \
  "{{ 'https://api.inumc.dpdns.org' }}/api/v1/wallpaper/random"</pre>
            <div class="side-actions">
              <router-link class="btn btn-secondary btn-sm" to="/wallpaper">接口文档</router-link>
              <button class="btn btn-secondary btn-sm" @click="copyValue('https://api.inumc.dpdns.org', 'base')">
                {{ copied === 'base' ? '已复制' : '复制域名' }}
              </button>
            </div>
          </section>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.auth-layout {
  display: grid;
  grid-template-columns: 1.1fr 440px;
  gap: 1.5rem;
  align-items: stretch;
}

@media (max-width: 900px) {
  .auth-layout {
    grid-template-columns: 1fr;
  }
}

.auth-intro {
  display: flex;
  flex-direction: column;
  justify-content: center;
  background:
    radial-gradient(circle at 88% 8%, color-mix(in srgb, var(--accent) 16%, transparent), transparent 48%),
    var(--bg2);
}

.auth-kicker {
  font-size: 0.7rem;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--accent2);
  font-weight: 700;
  margin-bottom: 0.7rem;
}

.auth-intro h2 {
  font-size: 1.55rem;
  font-weight: 800;
  line-height: 1.4;
  margin-bottom: 0.8rem;
}

.auth-intro p {
  color: var(--muted);
  font-size: 0.88rem;
  line-height: 1.8;
}

.auth-points {
  list-style: none;
  margin: 1.2rem 0;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.auth-points li {
  color: var(--ink);
  font-size: 0.84rem;
  padding-left: 1.3rem;
  position: relative;
}

.auth-points li::before {
  content: '→';
  position: absolute;
  left: 0;
  color: var(--accent);
}

.auth-links {
  display: flex;
  gap: 1.2rem;
  flex-wrap: wrap;
  font-size: 0.82rem;
}

.auth-links a {
  text-decoration: none;
}

.auth-panel {
  align-self: center;
}

.auth-footnote {
  margin-top: 0.9rem;
  color: var(--muted);
  font-size: 0.72rem;
  line-height: 1.7;
}

.console-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  margin-bottom: 1.25rem;
}

.console-user {
  display: flex;
  align-items: center;
  gap: 0.8rem;
}

.console-avatar {
  width: 44px;
  height: 44px;
  border-radius: 12px;
  display: grid;
  place-items: center;
  background: linear-gradient(135deg, var(--accent), var(--accent2));
  color: #fff;
  font-weight: 800;
  font-size: 1.1rem;
}

.console-name {
  font-weight: 700;
  font-size: 1.05rem;
}

.console-sub {
  color: var(--muted);
  font-size: 0.76rem;
}

.console-actions {
  display: flex;
  align-items: center;
  gap: 0.6rem;
}

.plan-pill {
  font-size: 0.72rem;
  font-weight: 700;
  color: var(--accent2);
  border: 1px solid color-mix(in srgb, var(--accent2) 36%, transparent);
  background: color-mix(in srgb, var(--accent2) 10%, transparent);
  border-radius: 999px;
  padding: 0.18rem 0.65rem;
}

.console-stats {
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 1rem;
  margin-bottom: 1.25rem;
}

@media (max-width: 800px) {
  .console-stats {
    grid-template-columns: repeat(2, 1fr);
  }
}

.console-stat {
  background: var(--bg2);
  border: 1px solid var(--rule);
  border-radius: 12px;
  padding: 1.1rem;
}

.console-stat .stat-value {
  font-size: 1.5rem;
  font-weight: 800;
  color: var(--accent);
  font-family: 'SF Mono', Monaco, Consolas, monospace;
}

.console-stat .stat-label {
  font-size: 0.72rem;
  color: var(--muted);
  margin-top: 0.2rem;
}

.console-stat .stat-sub {
  font-size: 0.7rem;
  color: var(--muted);
  opacity: 0.8;
  margin-top: 0.1rem;
}

.new-key-banner {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  border: 1px solid var(--accent2);
  background: color-mix(in srgb, var(--accent2) 8%, var(--bg2));
  border-radius: 12px;
  padding: 1rem 1.2rem;
  margin-bottom: 1.25rem;
}

.new-key-title {
  font-weight: 700;
  font-size: 0.9rem;
  color: var(--accent2);
  margin-bottom: 0.4rem;
}

.new-key-value {
  display: block;
  font-size: 0.82rem;
  color: var(--ink);
  background: var(--bg);
  border: 1px solid var(--rule);
  border-radius: 6px;
  padding: 0.45rem 0.65rem;
  word-break: break-all;
}

.new-key-hint {
  font-size: 0.72rem;
  color: var(--muted);
  margin-top: 0.4rem;
}

.console-grid {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 360px;
  gap: 1.25rem;
  align-items: start;
}

@media (max-width: 980px) {
  .console-grid {
    grid-template-columns: 1fr;
  }
}

.key-create {
  display: flex;
  gap: 0.6rem;
  margin-bottom: 1rem;
}

.key-create .form-input {
  flex: 1;
}

.key-list {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
}

.key-card {
  background: var(--bg);
  border: 1px solid var(--rule);
  border-radius: 10px;
  padding: 0.9rem 1rem;
}

.key-card.revoked {
  opacity: 0.6;
}

.key-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
}

.key-name {
  font-weight: 700;
  font-size: 0.9rem;
}

.key-badge {
  font-size: 0.64rem;
  font-weight: 700;
  color: var(--accent2);
  border: 1px solid color-mix(in srgb, var(--accent2) 32%, transparent);
  border-radius: 999px;
  padding: 0.05rem 0.45rem;
  margin-left: 0.5rem;
}

.revoked-badge {
  color: var(--error);
  border-color: color-mix(in srgb, var(--error) 32%, transparent);
}

.key-prefix {
  font-family: 'SF Mono', Monaco, Consolas, monospace;
  font-size: 0.78rem;
  color: var(--accent);
  margin-top: 0.45rem;
  letter-spacing: 0.04em;
}

.key-meta {
  display: flex;
  justify-content: space-between;
  gap: 0.8rem;
  flex-wrap: wrap;
  font-size: 0.72rem;
  color: var(--muted);
  margin-top: 0.35rem;
}

.usage-bar {
  height: 6px;
  background: var(--bg3);
  border-radius: 999px;
  overflow: hidden;
  margin-top: 0.55rem;
}

.usage-fill {
  height: 100%;
  background: linear-gradient(90deg, var(--accent), var(--accent2));
  border-radius: 999px;
  transition: width 0.3s;
}

.side-desc {
  color: var(--muted);
  font-size: 0.8rem;
  line-height: 1.7;
  margin-bottom: 0.8rem;
}

.side-link {
  display: inline-block;
  margin-top: 0.3rem;
  font-size: 0.8rem;
  text-decoration: none;
}

.console-code {
  background: var(--bg);
  border: 1px solid var(--rule);
  border-radius: 8px;
  padding: 0.8rem;
  font-size: 0.74rem;
  line-height: 1.7;
  color: var(--ink);
  overflow-x: auto;
  white-space: pre;
  margin: 0;
}

.side-actions {
  display: flex;
  gap: 0.6rem;
  margin-top: 0.9rem;
  flex-wrap: wrap;
}
</style>
