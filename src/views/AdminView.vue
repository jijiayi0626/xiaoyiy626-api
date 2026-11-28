<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { APP_VERSION } from '../lib/version';

const TOKEN_KEY = 'admin_token';
const token = ref(localStorage.getItem(TOKEN_KEY) || '');
const password = ref('');
const loginError = ref('');
const loginLoading = ref(false);

const activeTab = ref('overview');
const busy = ref(false);
const error = ref('');
const notice = ref(null);
let noticeTimer = null;

const overview = ref(null);
const settings = ref({
  hitokotoMode: 'mix',
  customGalleryEnabled: true,
  aiStrategy: 'round-robin',
  aiDefaultModel: '',
});

const quotes = reactive({ items: [], total: 0, page: 1, size: 10, q: '' });
const quoteForm = reactive({ id: '', text: '', from: '', from_who: '', type: 'e' });
const quoteBulk = ref('');

const gallery = reactive({ providers: [], customGalleryEnabled: true, imageCount: 0 });
const images = reactive({ items: [], total: 0, page: 1, size: 12, q: '' });
const imageForm = reactive({ url: '', title: '', from: '' });
const imageBulk = ref('');

const ai = reactive({ endpoints: [], strategy: 'round-robin', defaultModel: '' });
const endpointForm = reactive({ id: '', name: '', baseUrl: '', apiKey: '', model: '', enabled: true });
const showEndpointForm = ref(false);

const types = [
  ['a', '动画'], ['b', '漫画'], ['c', '游戏'], ['d', '文学'],
  ['e', '原创'], ['f', '来自网络'], ['g', '其他'], ['h', '影视'],
  ['i', '诗词'], ['j', '网易云'], ['k', '哲学'], ['l', '抖机灵'],
];

const isLoggedIn = computed(() => Boolean(token.value));
const pageCount = computed(() => Math.max(1, Math.ceil(quotes.total / quotes.size)));
const imagePageCount = computed(() => Math.max(1, Math.ceil(images.total / images.size)));

function flash(text, type = 'success') {
  notice.value = { text, type };
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => {
    notice.value = null;
  }, 3500);
}

function setError(err) {
  error.value = err.message || String(err);
  setTimeout(() => {
    error.value = '';
  }, 5000);
}

async function adminFetch(path, options = {}) {
  const headers = { ...(options.headers || {}) };
  headers.Authorization = `Bearer ${token.value}`;
  if (options.body && !headers['Content-Type']) {
    headers['Content-Type'] = 'application/json';
  }
  const res = await fetch(path, { ...options, headers });
  let payload = {};
  try {
    payload = await res.json();
  } catch {
    payload = {};
  }
  if (res.status === 401) {
    logout();
    throw new Error(payload.message || '登录已过期，请重新登录');
  }
  if (!res.ok) throw new Error(payload.message || `请求失败（${res.status}）`);
  return payload.data ?? payload;
}

async function login() {
  if (!password.value.trim()) {
    loginError.value = '请输入后台密码';
    return;
  }
  loginLoading.value = true;
  loginError.value = '';
  try {
    const res = await fetch('/api/admin/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: password.value }),
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(payload.message || '登录失败');
    token.value = payload.data.token;
    localStorage.setItem(TOKEN_KEY, token.value);
    password.value = '';
    await loadAll();
  } catch (err) {
    loginError.value = err.message;
  } finally {
    loginLoading.value = false;
  }
}

function logout() {
  token.value = '';
  localStorage.removeItem(TOKEN_KEY);
  overview.value = null;
  quotes.items = [];
  gallery.providers = [];
  images.items = [];
  ai.endpoints = [];
}

async function loadSettings() {
  settings.value = await adminFetch('/api/admin/settings');
}

async function saveSettings(patch) {
  const data = await adminFetch('/api/admin/settings', {
    method: 'PUT',
    body: JSON.stringify(patch),
  });
  settings.value = data;
  flash('设置已保存');
}

async function loadOverview() {
  overview.value = await adminFetch('/api/admin/overview');
}

async function loadQuotes() {
  const params = new URLSearchParams({ page: quotes.page, size: quotes.size, q: quotes.q });
  const data = await adminFetch(`/api/admin/hitokoto?${params}`);
  quotes.items = data.items;
  quotes.total = data.total;
}

async function loadGallery() {
  const providers = await adminFetch('/api/admin/timeline/providers');
  gallery.providers = providers.providers.map((item) => ({ ...item }));
  gallery.customGalleryEnabled = providers.customGalleryEnabled;
  gallery.imageCount = providers.imageCount;

  const params = new URLSearchParams({ page: images.page, size: images.size, q: images.q });
  const data = await adminFetch(`/api/admin/gallery/images?${params}`);
  images.items = data.items;
  images.total = data.total;
}

async function loadAi() {
  const data = await adminFetch('/api/admin/ai/endpoints');
  ai.endpoints = data.endpoints;
  ai.strategy = data.strategy;
  ai.defaultModel = data.defaultModel;
}

async function loadAll() {
  busy.value = true;
  error.value = '';
  try {
    await loadSettings();
    if (activeTab.value === 'overview') await loadOverview();
    if (activeTab.value === 'quotes') await loadQuotes();
    if (activeTab.value === 'gallery') await loadGallery();
    if (activeTab.value === 'ai') await loadAi();
  } catch (err) {
    setError(err);
  } finally {
    busy.value = false;
  }
}

async function switchTab(tab) {
  activeTab.value = tab;
  busy.value = true;
  error.value = '';
  try {
    if (tab === 'overview') await loadOverview();
    if (tab === 'quotes') await loadQuotes();
    if (tab === 'gallery') await loadGallery();
    if (tab === 'ai') await loadAi();
  } catch (err) {
    setError(err);
  } finally {
    busy.value = false;
  }
}

/* ---------------- 一言库 ---------------- */

function resetQuoteForm() {
  quoteForm.id = '';
  quoteForm.text = '';
  quoteForm.from = '';
  quoteForm.from_who = '';
  quoteForm.type = 'e';
}

function editQuote(item) {
  quoteForm.id = item.id;
  quoteForm.text = item.text;
  quoteForm.from = item.from;
  quoteForm.from_who = item.from_who;
  quoteForm.type = item.type || 'e';
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

async function saveQuote() {
  if (!quoteForm.text.trim()) {
    setError(new Error('请填写句子内容'));
    return;
  }
  busy.value = true;
  try {
    const payload = {
      text: quoteForm.text,
      from: quoteForm.from,
      from_who: quoteForm.from_who,
      type: quoteForm.type,
    };
    if (quoteForm.id) {
      await adminFetch(`/api/admin/hitokoto/${encodeURIComponent(quoteForm.id)}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      flash('一言已更新');
    } else {
      await adminFetch('/api/admin/hitokoto', { method: 'POST', body: JSON.stringify(payload) });
      flash('一言已添加');
    }
    resetQuoteForm();
    quotes.page = 1;
    await loadQuotes();
  } catch (err) {
    setError(err);
  } finally {
    busy.value = false;
  }
}

async function deleteQuote(item) {
  if (!window.confirm(`删除这条一言？\n${item.text.slice(0, 40)}`)) return;
  busy.value = true;
  try {
    await adminFetch(`/api/admin/hitokoto/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
    flash('已删除');
    await loadQuotes();
  } catch (err) {
    setError(err);
  } finally {
    busy.value = false;
  }
}

async function importQuotes() {
  if (!quoteBulk.value.trim()) {
    setError(new Error('请填写批量导入内容'));
    return;
  }
  busy.value = true;
  try {
    const data = await adminFetch('/api/admin/hitokoto/bulk', {
      method: 'POST',
      body: JSON.stringify({ lines: quoteBulk.value }),
    });
    quoteBulk.value = '';
    flash(`导入完成：新增 ${data.added} 条，跳过 ${data.skipped} 条`);
    quotes.page = 1;
    await loadQuotes();
  } catch (err) {
    setError(err);
  } finally {
    busy.value = false;
  }
}

async function searchQuotes() {
  quotes.page = 1;
  try {
    await loadQuotes();
  } catch (err) {
    setError(err);
  }
}

async function changeQuotePage(delta) {
  const next = quotes.page + delta;
  if (next < 1 || next > pageCount.value) return;
  quotes.page = next;
  try {
    await loadQuotes();
  } catch (err) {
    setError(err);
  }
}

/* ---------------- 图库 ---------------- */

async function saveProviders() {
  busy.value = true;
  try {
    await adminFetch('/api/admin/timeline/providers', {
      method: 'PUT',
      body: JSON.stringify({ providers: gallery.providers }),
    });
    await saveSettings({ customGalleryEnabled: gallery.customGalleryEnabled });
    flash('图源配置已保存');
    await loadGallery();
  } catch (err) {
    setError(err);
  } finally {
    busy.value = false;
  }
}

async function addImage() {
  if (!imageForm.url.trim()) {
    setError(new Error('请填写图片地址'));
    return;
  }
  busy.value = true;
  try {
    await adminFetch('/api/admin/gallery/images', {
      method: 'POST',
      body: JSON.stringify(imageForm),
    });
    imageForm.url = '';
    imageForm.title = '';
    imageForm.from = '';
    flash('图片已添加');
    images.page = 1;
    await loadGallery();
  } catch (err) {
    setError(err);
  } finally {
    busy.value = false;
  }
}

async function deleteImage(item) {
  if (!window.confirm('删除这张图片？')) return;
  busy.value = true;
  try {
    await adminFetch(`/api/admin/gallery/images/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
    flash('图片已删除');
    await loadGallery();
  } catch (err) {
    setError(err);
  } finally {
    busy.value = false;
  }
}

async function importImages() {
  if (!imageBulk.value.trim()) {
    setError(new Error('请填写批量导入内容'));
    return;
  }
  busy.value = true;
  try {
    const data = await adminFetch('/api/admin/gallery/images/bulk', {
      method: 'POST',
      body: JSON.stringify({ lines: imageBulk.value }),
    });
    imageBulk.value = '';
    flash(`导入完成：新增 ${data.added} 张，跳过 ${data.skipped} 张`);
    images.page = 1;
    await loadGallery();
  } catch (err) {
    setError(err);
  } finally {
    busy.value = false;
  }
}

async function searchImages() {
  images.page = 1;
  try {
    await loadGallery();
  } catch (err) {
    setError(err);
  }
}

async function changeImagePage(delta) {
  const next = images.page + delta;
  if (next < 1 || next > imagePageCount.value) return;
  images.page = next;
  try {
    await loadGallery();
  } catch (err) {
    setError(err);
  }
}

/* ---------------- AI 通道 ---------------- */

function resetEndpointForm() {
  endpointForm.id = '';
  endpointForm.name = '';
  endpointForm.baseUrl = '';
  endpointForm.apiKey = '';
  endpointForm.model = '';
  endpointForm.enabled = true;
  showEndpointForm.value = false;
}

function editEndpoint(item) {
  endpointForm.id = item.id;
  endpointForm.name = item.name;
  endpointForm.baseUrl = item.baseUrl;
  endpointForm.apiKey = '';
  endpointForm.model = item.model;
  endpointForm.enabled = item.enabled;
  showEndpointForm.value = true;
}

async function saveEndpoint() {
  if (!endpointForm.baseUrl.trim()) {
    setError(new Error('请填写 Base URL'));
    return;
  }
  busy.value = true;
  try {
    const payload = {
      name: endpointForm.name,
      baseUrl: endpointForm.baseUrl,
      model: endpointForm.model,
      enabled: endpointForm.enabled,
      apiKey: endpointForm.apiKey,
    };
    if (endpointForm.id) {
      await adminFetch(`/api/admin/ai/endpoints/${encodeURIComponent(endpointForm.id)}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      flash('通道已更新');
    } else {
      await adminFetch('/api/admin/ai/endpoints', { method: 'POST', body: JSON.stringify(payload) });
      flash('通道已添加');
    }
    resetEndpointForm();
    await loadAi();
  } catch (err) {
    setError(err);
  } finally {
    busy.value = false;
  }
}

async function toggleEndpoint(item) {
  try {
    await adminFetch(`/api/admin/ai/endpoints/${encodeURIComponent(item.id)}`, {
      method: 'PUT',
      body: JSON.stringify({ enabled: item.enabled }),
    });
    flash(item.enabled ? '通道已启用' : '通道已停用');
    await loadAi();
  } catch (err) {
    setError(err);
  }
}

async function deleteEndpoint(item) {
  if (!window.confirm(`删除通道「${item.name}」？`)) return;
  busy.value = true;
  try {
    await adminFetch(`/api/admin/ai/endpoints/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
    flash('通道已删除');
    await loadAi();
  } catch (err) {
    setError(err);
  } finally {
    busy.value = false;
  }
}

async function testEndpoint(item) {
  busy.value = true;
  try {
    const data = await adminFetch(`/api/admin/ai/endpoints/${encodeURIComponent(item.id)}/test`, {
      method: 'POST',
    });
    item.status = data;
    flash(data.ok ? `「${item.name}」测活通过，${data.latency}ms` : `「${item.name}」测活失败`, data.ok ? 'success' : 'error');
    await loadAi();
  } catch (err) {
    setError(err);
  } finally {
    busy.value = false;
  }
}

async function testAll() {
  busy.value = true;
  try {
    const data = await adminFetch('/api/admin/ai/test-all', { method: 'POST' });
    const ok = data.results.filter((item) => item.ok).length;
    flash(`测活完成：${ok} / ${data.results.length} 个通道可用`);
    await loadAi();
  } catch (err) {
    setError(err);
  } finally {
    busy.value = false;
  }
}

async function saveAiSettings() {
  busy.value = true;
  try {
    await saveSettings({ aiStrategy: ai.strategy, aiDefaultModel: ai.defaultModel });
    await loadAi();
  } catch (err) {
    setError(err);
  } finally {
    busy.value = false;
  }
}

function statusClass(status) {
  if (!status) return 'unknown';
  return status.ok ? 'ok' : 'down';
}

function statusText(status) {
  if (!status) return '未检测';
  return status.ok ? '正常' : '异常';
}

function formatTime(value) {
  if (!value) return '-';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '-';
  return date.toLocaleString('zh-CN', { hour12: false });
}

onMounted(async () => {
  if (!token.value) return;
  busy.value = true;
  try {
    await loadSettings();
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
      <span class="header-badge">Admin Console</span>
      <h1>后台管理</h1>
      <p>自定义一言库、图库、AI 通道与站点配置</p>
    </header>

    <div v-if="!isLoggedIn" class="panel admin-login">
      <h2 class="panel-title">管理员登录</h2>
      <div class="form-group">
        <label class="form-label">后台密码</label>
        <input
          v-model="password"
          type="password"
          class="form-input"
          placeholder="请输入 ADMIN_PASSWORD"
          @keydown.enter="login"
        />
      </div>
      <p v-if="loginError" class="ai-error" style="margin-bottom: 0.75rem;">{{ loginError }}</p>
      <button class="btn" style="width: 100%;" :disabled="loginLoading" @click="login">
        <span v-if="loginLoading" class="loading"></span>
        {{ loginLoading ? '登录中…' : '登录' }}
      </button>
      <p class="settings-hint" style="margin-top: 1rem;">
        密码通过 <code>wrangler secret put ADMIN_PASSWORD</code> 配置，不会存储在代码中。
      </p>
    </div>

    <template v-else>
      <div class="admin-topbar">
        <div class="tab-buttons" style="margin-bottom: 0;">
          <button class="tab-btn" :class="{ active: activeTab === 'overview' }" @click="switchTab('overview')">概览</button>
          <button class="tab-btn" :class="{ active: activeTab === 'quotes' }" @click="switchTab('quotes')">一言库</button>
          <button class="tab-btn" :class="{ active: activeTab === 'gallery' }" @click="switchTab('gallery')">图库</button>
          <button class="tab-btn" :class="{ active: activeTab === 'ai' }" @click="switchTab('ai')">AI 通道</button>
        </div>
        <div class="admin-topbar-right">
          <span class="muted" style="font-size: 0.78rem;">v{{ APP_VERSION }}</span>
          <button class="btn btn-secondary btn-sm" @click="logout">退出登录</button>
        </div>
      </div>

      <div v-if="notice" class="notice" :class="notice.type === 'error' ? 'error' : ''">
        <div class="notice-title">{{ notice.type === 'error' ? '操作失败' : '操作成功' }}</div>
        <p style="color: var(--muted); font-size: 0.84rem;">{{ notice.text }}</p>
      </div>
      <div v-if="error" class="notice error">
        <div class="notice-title">请求错误</div>
        <p style="color: var(--muted); font-size: 0.84rem;">{{ error }}</p>
      </div>

      <!-- 概览 -->
      <div v-show="activeTab === 'overview'">
        <div v-if="!overview" class="panel empty-state">
          <span v-if="busy" class="loading"></span> 加载中…
        </div>
        <template v-else>
          <div class="admin-stats">
            <div class="stat-card"><div class="stat-value">{{ overview.quotes }}</div><div class="stat-label">自定义一言</div></div>
            <div class="stat-card"><div class="stat-value">{{ overview.images }}</div><div class="stat-label">图库图片</div></div>
            <div class="stat-card"><div class="stat-value">{{ overview.providers }}</div><div class="stat-label">启用图源</div></div>
            <div class="stat-card"><div class="stat-value" style="font-size: 1.05rem;">{{ overview.ai.mode }}</div><div class="stat-label">AI 模式</div></div>
            <div class="stat-card"><div class="stat-value" style="font-size: 1.05rem;">{{ overview.version }}</div><div class="stat-label">当前版本</div></div>
          </div>

          <div class="panel" style="margin-top: 1.25rem;">
            <h2 class="panel-title">AI 通道状态</h2>
            <div v-if="!overview.ai.endpoints.length" class="empty-state">
              还没有配置 OpenAI 通道，当前使用 Workers AI 或环境变量。
            </div>
            <table v-else class="admin-table">
              <thead><tr><th>名称</th><th>模型</th><th>启用</th><th>状态</th><th>延迟</th><th>最近检测</th></tr></thead>
              <tbody>
                <tr v-for="item in overview.ai.endpoints" :key="item.id">
                  <td>{{ item.name }}</td>
                  <td class="mono" style="font-size: 0.76rem;">{{ item.model || '-' }}</td>
                  <td>{{ item.enabled ? '是' : '否' }}</td>
                  <td><span class="status-dot" :class="statusClass(item.status)"></span>{{ statusText(item.status) }}</td>
                  <td>{{ item.status ? `${item.status.latency}ms` : '-' }}</td>
                  <td style="font-size: 0.76rem; color: var(--muted);">{{ item.status ? formatTime(item.status.checkedAt) : '-' }}</td>
                </tr>
              </tbody>
            </table>
          </div>
        </template>
      </div>

      <!-- 一言库 -->
      <div v-show="activeTab === 'quotes'" class="admin-grid">
        <div class="panel">
          <h2 class="panel-title">{{ quoteForm.id ? '编辑一言' : '添加一言' }}</h2>
          <div class="form-group">
            <label class="form-label">句子内容 <span class="required-marker">(必需)</span></label>
            <textarea v-model="quoteForm.text" class="form-input" placeholder="输入一句想收录的话"></textarea>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">出处</label>
              <input v-model="quoteForm.from" class="form-input" placeholder="如：某部作品" />
            </div>
            <div class="form-group">
              <label class="form-label">作者</label>
              <input v-model="quoteForm.from_who" class="form-input" placeholder="如：佚名" />
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">分类</label>
            <select v-model="quoteForm.type" class="form-input">
              <option v-for="item in types" :key="item[0]" :value="item[0]">{{ item[1] }}</option>
            </select>
          </div>
          <div style="display: flex; gap: 0.6rem;">
            <button class="btn" :disabled="busy" @click="saveQuote">{{ quoteForm.id ? '保存修改' : '添加' }}</button>
            <button v-if="quoteForm.id" class="btn btn-secondary" @click="resetQuoteForm">取消编辑</button>
          </div>

          <hr style="border: none; border-top: 1px solid var(--rule); margin: 1.5rem 0;" />

          <div class="form-group">
            <label class="form-label">批量导入</label>
            <textarea
              v-model="quoteBulk"
              class="form-input"
              style="min-height: 110px;"
              placeholder="每行一条：句子|出处|作者|分类&#10;分类可省略，默认 e（原创）"
            ></textarea>
          </div>
          <button class="btn btn-secondary" :disabled="busy" @click="importQuotes">批量导入</button>

          <hr style="border: none; border-top: 1px solid var(--rule); margin: 1.5rem 0;" />

          <div class="form-group">
            <label class="form-label">一言模式</label>
            <select v-model="settings.hitokotoMode" class="form-input">
              <option value="mix">混合：自定义库 + 远程各一半</option>
              <option value="custom">仅自定义库</option>
              <option value="remote">仅远程一言</option>
            </select>
          </div>
          <button class="btn btn-secondary" :disabled="busy" @click="saveSettings({ hitokotoMode: settings.hitokotoMode })">保存模式</button>
        </div>

        <div class="panel">
          <h2 class="panel-title">
            <span>一言列表（{{ quotes.total }}）</span>
            <span class="version-badge">v{{ APP_VERSION }}</span>
          </h2>
          <div class="admin-toolbar">
            <input v-model="quotes.q" class="form-input" placeholder="搜索句子 / 出处 / 作者" @keydown.enter="searchQuotes" />
            <button class="btn btn-secondary btn-sm" @click="searchQuotes">搜索</button>
          </div>

          <div v-if="!quotes.items.length" class="empty-state">暂无自定义一言</div>
          <table v-else class="admin-table">
            <thead><tr><th>内容</th><th>出处</th><th>分类</th><th>操作</th></tr></thead>
            <tbody>
              <tr v-for="item in quotes.items" :key="item.id">
                <td class="quote-cell">{{ item.text }}</td>
                <td style="font-size: 0.78rem; color: var(--muted);">{{ item.from || '-' }}<br>{{ item.from_who || '' }}</td>
                <td><span class="tag-mini">{{ item.type }}</span></td>
                <td class="actions">
                  <button class="btn btn-secondary btn-sm" @click="editQuote(item)">编辑</button>
                  <button class="btn btn-warning btn-sm" @click="deleteQuote(item)">删除</button>
                </td>
              </tr>
            </tbody>
          </table>

          <div v-if="quotes.total > quotes.size" class="pager">
            <button class="btn btn-secondary btn-sm" :disabled="quotes.page <= 1" @click="changeQuotePage(-1)">上一页</button>
            <span class="muted">{{ quotes.page }} / {{ pageCount }}</span>
            <button class="btn btn-secondary btn-sm" :disabled="quotes.page >= pageCount" @click="changeQuotePage(1)">下一页</button>
          </div>
        </div>
      </div>

      <!-- 图库 -->
      <div v-show="activeTab === 'gallery'" class="admin-grid">
        <div class="panel">
          <h2 class="panel-title">图源配置</h2>
          <div class="form-group">
            <label class="form-label">
              <input v-model="gallery.customGalleryEnabled" type="checkbox" style="margin-right: 0.4rem;" />
              在图片 API 中显示「自定义图库」
            </label>
          </div>
          <table class="admin-table provider-table">
            <thead><tr><th>启用</th><th>图源</th><th>名称</th><th>类型</th></tr></thead>
            <tbody>
              <tr v-for="item in gallery.providers" :key="item.id">
                <td><input v-model="item.enabled" type="checkbox" /></td>
                <td class="mono" style="font-size: 0.74rem;">{{ item.id }}</td>
                <td><input v-model="item.name" class="form-input" style="padding: 0.35rem 0.5rem; font-size: 0.8rem;" /></td>
                <td><input v-model="item.type" class="form-input" style="padding: 0.35rem 0.5rem; font-size: 0.8rem;" /></td>
              </tr>
            </tbody>
          </table>
          <button class="btn" style="margin-top: 1rem;" :disabled="busy" @click="saveProviders">保存图源配置</button>
        </div>

        <div class="panel">
          <h2 class="panel-title">自定义图库（{{ images.total }}）</h2>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">图片 URL <span class="required-marker">(必需)</span></label>
              <input v-model="imageForm.url" class="form-input" placeholder="https://..." />
            </div>
            <div class="form-group">
              <label class="form-label">标题</label>
              <input v-model="imageForm.title" class="form-input" placeholder="可选" />
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">来源 / 作者</label>
            <input v-model="imageForm.from" class="form-input" placeholder="可选" />
          </div>
          <button class="btn" :disabled="busy" @click="addImage">添加图片</button>

          <div class="admin-toolbar" style="margin-top: 1.25rem;">
            <input v-model="images.q" class="form-input" placeholder="搜索标题 / URL" @keydown.enter="searchImages" />
            <button class="btn btn-secondary btn-sm" @click="searchImages">搜索</button>
          </div>

          <div v-if="!images.items.length" class="empty-state">暂无自定义图片</div>
          <div v-else class="image-grid">
            <div v-for="item in images.items" :key="item.id" class="image-card">
              <img :src="item.url" :alt="item.title || '图片'" referrerpolicy="no-referrer" />
              <div class="image-meta">
                <div class="image-title">{{ item.title || '未命名' }}</div>
                <div class="image-from">{{ item.from || '-' }}</div>
              </div>
              <button class="btn btn-warning btn-sm" @click="deleteImage(item)">删除</button>
            </div>
          </div>

          <div v-if="images.total > images.size" class="pager">
            <button class="btn btn-secondary btn-sm" :disabled="images.page <= 1" @click="changeImagePage(-1)">上一页</button>
            <span class="muted">{{ images.page }} / {{ imagePageCount }}</span>
            <button class="btn btn-secondary btn-sm" :disabled="images.page >= imagePageCount" @click="changeImagePage(1)">下一页</button>
          </div>

          <hr style="border: none; border-top: 1px solid var(--rule); margin: 1.25rem 0;" />
          <div class="form-group">
            <label class="form-label">批量导入图片</label>
            <textarea v-model="imageBulk" class="form-input" style="min-height: 90px;" placeholder="每行一张：图片URL|标题|来源"></textarea>
          </div>
          <button class="btn btn-secondary" :disabled="busy" @click="importImages">批量导入</button>
        </div>
      </div>

      <!-- AI 通道 -->
      <div v-show="activeTab === 'ai'">
        <div class="panel">
          <h2 class="panel-title">调度设置</h2>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">调度策略</label>
              <select v-model="ai.strategy" class="form-input">
                <option value="round-robin">轮询：每次请求切换通道</option>
                <option value="failover">故障转移：按顺序尝试，失败换下一个</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">默认模型</label>
              <input v-model="ai.defaultModel" class="form-input" placeholder="留空则跟随通道配置" />
            </div>
          </div>
          <div style="display: flex; gap: 0.6rem; flex-wrap: wrap;">
            <button class="btn" :disabled="busy" @click="saveAiSettings">保存设置</button>
            <button class="btn btn-secondary" :disabled="busy" @click="testAll">全部测活</button>
          </div>
          <p class="settings-hint">
            通道超过 15 分钟未检测时，AI 请求会自动触发一次后台测活；也可随时手动「全部测活」。
            失败且 30 分钟内的通道会被优先跳过。
          </p>
        </div>

        <div class="panel" style="margin-top: 1.25rem;">
          <h2 class="panel-title">
            <span>OpenAI 兼容通道（{{ ai.endpoints.length }}）</span>
            <button class="btn btn-sm" @click="showEndpointForm = !showEndpointForm">
              {{ showEndpointForm ? '收起' : '添加通道' }}
            </button>
          </h2>

          <div v-if="showEndpointForm" class="endpoint-form">
            <div class="form-row">
              <div class="form-group">
                <label class="form-label">名称</label>
                <input v-model="endpointForm.name" class="form-input" placeholder="如：DeepSeek 主通道" />
              </div>
              <div class="form-group">
                <label class="form-label">模型</label>
                <input v-model="endpointForm.model" class="form-input" placeholder="如：deepseek-chat" />
              </div>
            </div>
            <div class="form-group">
              <label class="form-label">Base URL <span class="required-marker">(必需)</span></label>
              <input v-model="endpointForm.baseUrl" class="form-input" placeholder="https://api.deepseek.com/v1" />
            </div>
            <div class="form-group">
              <label class="form-label">API Key</label>
              <input v-model="endpointForm.apiKey" type="password" class="form-input" :placeholder="endpointForm.id ? '留空保持原 Key' : 'sk-...'" />
            </div>
            <div class="form-group">
              <label class="form-label">
                <input v-model="endpointForm.enabled" type="checkbox" style="margin-right: 0.4rem;" />启用
              </label>
            </div>
            <div style="display: flex; gap: 0.6rem;">
              <button class="btn" :disabled="busy" @click="saveEndpoint">{{ endpointForm.id ? '保存修改' : '添加' }}</button>
              <button class="btn btn-secondary" @click="resetEndpointForm">取消</button>
            </div>
          </div>

          <div v-if="!ai.endpoints.length" class="empty-state">
            暂无 OpenAI 通道，当前使用 Workers AI。添加通道后自动优先使用通道。
          </div>
          <div v-else class="endpoint-list">
            <div v-for="item in ai.endpoints" :key="item.id" class="endpoint-card">
              <div class="endpoint-head">
                <div>
                  <span class="endpoint-name">{{ item.name }}</span>
                  <span class="status-dot" :class="statusClass(item.status)"></span>
                  <span class="status-text">{{ statusText(item.status) }}</span>
                </div>
                <div class="endpoint-actions">
                  <label class="mini-toggle">
                    <input v-model="item.enabled" type="checkbox" @change="toggleEndpoint(item)" />启用
                  </label>
                  <button class="btn btn-secondary btn-sm" :disabled="busy" @click="testEndpoint(item)">测活</button>
                  <button class="btn btn-secondary btn-sm" @click="editEndpoint(item)">编辑</button>
                  <button class="btn btn-warning btn-sm" @click="deleteEndpoint(item)">删除</button>
                </div>
              </div>
              <div class="endpoint-meta">
                <span>Base URL：<code>{{ item.baseUrl }}</code></span>
                <span>模型：<code>{{ item.model || '跟随默认' }}</code></span>
                <span>Key：<code>{{ item.apiKey || '未设置' }}</code></span>
                <span v-if="item.status">延迟：{{ item.status.latency }}ms · {{ formatTime(item.status.checkedAt) }}</span>
                <span v-if="item.status && !item.status.ok" style="color: var(--error);">错误：{{ item.status.error }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.admin-login {
  max-width: 440px;
  margin: 0 auto;
}

.admin-topbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  margin-bottom: 1.25rem;
}

.admin-topbar-right {
  display: flex;
  align-items: center;
  gap: 0.6rem;
}

.admin-stats {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 1rem;
}

.stat-card {
  background: var(--bg2);
  border: 1px solid var(--rule);
  border-radius: 12px;
  padding: 1.1rem;
  text-align: center;
}

.stat-card .stat-value {
  font-size: 1.6rem;
  font-weight: 800;
  color: var(--accent);
  font-family: 'SF Mono', Monaco, Consolas, monospace;
}

.stat-card .stat-label {
  font-size: 0.74rem;
  color: var(--muted);
  margin-top: 0.2rem;
}

.admin-grid {
  display: grid;
  grid-template-columns: 380px minmax(0, 1fr);
  gap: 1.25rem;
  align-items: start;
}

@media (max-width: 1000px) {
  .admin-grid {
    grid-template-columns: 1fr;
  }
}

.admin-table {
  font-size: 0.82rem;
}

.admin-table th,
.admin-table td {
  padding: 0.55rem 0.5rem;
}

.quote-cell {
  max-width: 360px;
  line-height: 1.55;
}

.tag-mini {
  display: inline-block;
  font-size: 0.68rem;
  padding: 0.06rem 0.4rem;
  border-radius: 4px;
  background: var(--bg);
  border: 1px solid var(--rule);
  color: var(--muted);
}

.admin-toolbar {
  display: flex;
  gap: 0.5rem;
  margin-bottom: 0.9rem;
}

.admin-toolbar .form-input {
  flex: 1;
}

.actions {
  display: flex;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.pager {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.9rem;
  margin-top: 1rem;
  font-size: 0.8rem;
}

.provider-table .form-input {
  min-width: 90px;
}

.image-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(140px, 1fr));
  gap: 0.9rem;
}

.image-card {
  background: var(--bg);
  border: 1px solid var(--rule);
  border-radius: 10px;
  overflow: hidden;
  display: flex;
  flex-direction: column;
}

.image-card img {
  width: 100%;
  height: 100px;
  object-fit: cover;
  background: var(--bg3);
}

.image-meta {
  padding: 0.5rem 0.6rem;
  flex: 1;
}

.image-title {
  font-size: 0.76rem;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.image-from {
  font-size: 0.68rem;
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.image-card .btn {
  margin: 0 0.6rem 0.6rem;
}

.endpoint-list {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.endpoint-card {
  background: var(--bg);
  border: 1px solid var(--rule);
  border-radius: 10px;
  padding: 0.9rem 1rem;
}

.endpoint-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.endpoint-name {
  font-weight: 700;
  margin-right: 0.5rem;
}

.endpoint-actions {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.mini-toggle {
  font-size: 0.75rem;
  color: var(--muted);
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

.endpoint-meta {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  margin-top: 0.55rem;
  font-size: 0.76rem;
  color: var(--muted);
  word-break: break-all;
}

.endpoint-meta code {
  color: var(--accent);
  font-size: 0.74rem;
}

.endpoint-form {
  background: var(--bg);
  border: 1px solid var(--accent);
  border-radius: 10px;
  padding: 1rem;
  margin-bottom: 1rem;
}

.status-dot {
  display: inline-block;
  width: 8px;
  height: 8px;
  border-radius: 50%;
  margin: 0 0.35rem;
  background: var(--muted);
  vertical-align: 1px;
}

.status-dot.ok {
  background: var(--success);
}

.status-dot.down {
  background: var(--error);
}

.status-text {
  font-size: 0.72rem;
  color: var(--muted);
}
</style>
