<script setup>
import { computed, onMounted, reactive, ref } from 'vue';
import { APP_VERSION } from '../lib/version';
import { copyToClipboard } from '../lib/utils';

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

const usageRows = computed(() => {
  const usage = overview.value?.usage;
  if (!usage?.estimate) return [];
  const rows = [
    { label: 'Worker 请求', value: usage.estimate.workerRequests, limit: usage.free.workerRequests, note: '每次 /api 请求约 1 次' },
    { label: 'KV 读取（估算）', value: usage.estimate.kvReads, limit: usage.free.kvReads, note: 'Key、用户、句子库、壁纸库' },
    { label: 'Durable Object（估算）', value: usage.estimate.doRequests, limit: usage.free.doRequests, note: '限流计数与全局统计' },
  ];
  return rows.map((row) => ({
    ...row,
    percent: Math.min(100, Math.round((Number(row.value) / row.limit) * 1000) / 10),
  }));
});

const ENDPOINT_NAMES = {
  wallpaper: '壁纸',
  quote: '句子',
  hitokoto: '一言',
  ai: 'AI',
  images: '图片',
  account: '账号',
  admin: '后台',
  other: '其他',
};

function endpointLabel(name) {
  return ENDPOINT_NAMES[name] || name;
}

function formatNumber(value) {
  return Number(value || 0).toLocaleString('zh-CN');
}

const settings = ref({
  hitokotoMode: 'mix',
  customGalleryEnabled: true,
  aiStrategy: 'round-robin',
  aiDefaultModel: '',
});

const nodeInfo = ref({ role: 'master', name: '主站', master: '', version: '' });
const nodeInfoReady = ref(false);
const upstream = ref({
  enabled: false,
  mode: 'fallback',
  nodes: [],
});
const nodeStats = ref([]);
const nodeStatsLoading = ref(false);

const quotes = reactive({ items: [], total: 0, page: 1, size: 10, q: '' });
const quoteForm = reactive({
  id: '',
  text: '',
  from: '',
  from_who: '',
  dynasty: '',
  type: 'e',
  appreciation: '',
  background: '',
  tags: '',
  related: '',
});
const quoteBulk = ref('');

const gallery = reactive({ providers: [], customGalleryEnabled: true, imageCount: 0 });
const images = reactive({ items: [], total: 0, page: 1, size: 12, q: '' });
const imageForm = reactive({
  id: '',
  url: '',
  title: '',
  from: '',
  category: '',
  tags: '',
  author: '',
  license: '',
  resolution: '',
  thumb: '',
});
const imageBulk = ref('');

const users = reactive({ items: [], total: 0, page: 1, size: 12, q: '' });
const keys = reactive({ items: [], total: 0, page: 1, size: 12, q: '' });
const codes = reactive({ items: [], total: 0, page: 1, size: 12, status: '' });
const codeForm = reactive({ plan: 'basic', days: 30, count: 5 });
const generatedCodes = ref([]);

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
const userPageCount = computed(() => Math.max(1, Math.ceil(users.total / users.size)));
const keyPageCount = computed(() => Math.max(1, Math.ceil(keys.total / keys.size)));
const codePageCount = computed(() => Math.max(1, Math.ceil(codes.total / codes.size)));
const onlineNodes = computed(() => nodeStats.value.filter((item) => item.stats?.online).length);
const totalNodeRequests = computed(() =>
  nodeStats.value.reduce((sum, item) => sum + (Number(item.stats?.usage?.dayCount) || 0), 0)
);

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

async function loadNodeInfo() {
  try {
    nodeInfo.value = await adminFetch('/api/node/info');
  } catch {
    nodeInfo.value = { role: 'master', name: '主站', master: '', version: '' };
  }
  nodeInfoReady.value = true;
  if (nodeInfo.value.role !== 'master' && activeTab.value === 'upstream') {
    activeTab.value = 'overview';
  }
}

async function loadSettings() {
  settings.value = await adminFetch('/api/admin/settings');
  applyUpstream(settings.value.upstream);
}

function applyUpstream(data = {}) {
  upstream.value = {
    enabled: Boolean(data.enabled),
    mode: data.mode || 'fallback',
    nodes: (data.nodes || []).map((node, index) => ({
      id: node.id || '',
      name: node.name || `节点 ${index + 1}`,
      baseUrl: node.baseUrl || '',
      enabled: node.enabled !== false,
      priority: Number(node.priority) || index + 1,
      note: node.note || '',
      apiKey: '',
      token: '',
      hasApiKey: Boolean(node.hasApiKey),
      hasToken: Boolean(node.hasToken),
      apiKeyHint: node.apiKeyHint || '',
      tokenHint: node.tokenHint || '',
      clearApiKey: false,
      clearToken: false,
    })),
  };
}

async function loadUpstream() {
  const data = await adminFetch('/api/admin/settings');
  settings.value = data;
  applyUpstream(data.upstream);
  await loadNodeStats();
}

async function loadNodeStats() {
  nodeStatsLoading.value = true;
  try {
    const data = await adminFetch('/api/admin/upstream/stats');
    nodeStats.value = data.nodes || [];
  } finally {
    nodeStatsLoading.value = false;
  }
}

function addUpstreamNode() {
  upstream.value.nodes.push({
    id: '',
    name: `节点 ${upstream.value.nodes.length + 1}`,
    baseUrl: '',
    enabled: true,
    priority: upstream.value.nodes.length + 1,
    note: '',
    apiKey: '',
    token: '',
    hasApiKey: false,
    hasToken: false,
    apiKeyHint: '',
    tokenHint: '',
    clearApiKey: false,
    clearToken: false,
  });
}

function removeUpstreamNode(index) {
  const node = upstream.value.nodes[index];
  if (!node) return;
  upstream.value.nodes.splice(index, 1);
  if (!upstream.value.nodes.length) upstream.value.enabled = false;
  if (!node.id) return;
  persistUpstream()
    .then(() => {
      flash(`已删除节点「${node.name || '未命名'}」`);
    })
    .catch((err) => {
      upstream.value.nodes.splice(index, 0, node);
      setError(err);
    });
}

async function persistUpstream() {
  const payload = {
    enabled: upstream.value.nodes.length ? Boolean(upstream.value.enabled) : false,
    mode: upstream.value.mode,
    nodes: upstream.value.nodes.map((node) => ({
      id: node.id || undefined,
      name: node.name,
      baseUrl: node.baseUrl,
      enabled: node.enabled,
      priority: node.priority,
      note: node.note,
      ...(node.apiKey ? { apiKey: node.apiKey } : {}),
      ...(node.token ? { token: node.token } : {}),
      ...(node.clearApiKey ? { clearApiKey: true } : {}),
      ...(node.clearToken ? { clearToken: true } : {}),
    })),
  };

  const data = await adminFetch('/api/admin/settings', {
    method: 'PUT',
    body: JSON.stringify({ upstream: payload }),
  });
  settings.value = data;
  applyUpstream(data.upstream);
  await loadNodeStats();
}

async function saveUpstream() {
  busy.value = true;
  try {
    await persistUpstream();
    flash('上游节点已保存');
  } catch (err) {
    setError(err);
  } finally {
    busy.value = false;
  }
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

async function loadUsers() {
  const params = new URLSearchParams({ page: users.page, size: users.size, q: users.q });
  const data = await adminFetch(`/api/admin/users?${params}`);
  users.items = data.items;
  users.total = data.total;
}

async function loadKeys() {
  const params = new URLSearchParams({ page: keys.page, size: keys.size, q: keys.q });
  const data = await adminFetch(`/api/admin/keys?${params}`);
  keys.items = data.items;
  keys.total = data.total;
}

async function loadCodes() {
  const params = new URLSearchParams({ page: codes.page, size: codes.size });
  if (codes.status) params.set('status', codes.status);
  const data = await adminFetch(`/api/admin/codes?${params}`);
  codes.items = data.items;
  codes.total = data.total;
}

async function loadAll() {
  busy.value = true;
  error.value = '';
  try {
    await loadNodeInfo();
    await loadSettings();
    if (activeTab.value === 'overview') await loadOverview();
    if (activeTab.value === 'quotes') await loadQuotes();
    if (activeTab.value === 'gallery') await loadGallery();
    if (activeTab.value === 'users') await loadUsers();
    if (activeTab.value === 'keys') await loadKeys();
    if (activeTab.value === 'codes') await loadCodes();
    if (activeTab.value === 'ai') await loadAi();
    if (activeTab.value === 'upstream') await loadUpstream();
  } catch (err) {
    setError(err);
  } finally {
    busy.value = false;
  }
}

async function switchTab(tab) {
  if (nodeInfo.value.role !== 'master' && tab === 'upstream') return;
  activeTab.value = tab;
  busy.value = true;
  error.value = '';
  try {
    if (tab === 'overview') await loadOverview();
    if (tab === 'quotes') await loadQuotes();
    if (tab === 'gallery') await loadGallery();
    if (tab === 'users') await loadUsers();
    if (tab === 'keys') await loadKeys();
    if (tab === 'codes') await loadCodes();
    if (tab === 'ai') await loadAi();
    if (tab === 'upstream') await loadUpstream();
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
  quoteForm.dynasty = '';
  quoteForm.type = 'e';
  quoteForm.appreciation = '';
  quoteForm.background = '';
  quoteForm.tags = '';
  quoteForm.related = '';
}

function editQuote(item) {
  quoteForm.id = item.id;
  quoteForm.text = item.text;
  quoteForm.from = item.from;
  quoteForm.from_who = item.from_who;
  quoteForm.dynasty = item.dynasty || '';
  quoteForm.type = item.type || 'e';
  quoteForm.appreciation = item.appreciation || '';
  quoteForm.background = item.background || '';
  quoteForm.tags = (item.tags || []).join(', ');
  quoteForm.related = (item.related || []).join(', ');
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
      dynasty: quoteForm.dynasty,
      type: quoteForm.type,
      appreciation: quoteForm.appreciation,
      background: quoteForm.background,
      tags: quoteForm.tags,
      related: quoteForm.related,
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
    const payload = {
      url: imageForm.url,
      title: imageForm.title,
      from: imageForm.from,
      category: imageForm.category,
      tags: imageForm.tags,
      author: imageForm.author,
      license: imageForm.license,
      resolution: imageForm.resolution,
      thumb: imageForm.thumb,
    };
    if (imageForm.id) {
      await adminFetch(`/api/admin/gallery/images/${encodeURIComponent(imageForm.id)}`, {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      flash('图片已更新');
    } else {
      await adminFetch('/api/admin/gallery/images', {
        method: 'POST',
        body: JSON.stringify(payload),
      });
      flash('图片已添加');
    }
    resetImageForm();
    images.page = 1;
    await loadGallery();
  } catch (err) {
    setError(err);
  } finally {
    busy.value = false;
  }
}

function resetImageForm() {
  imageForm.id = '';
  imageForm.url = '';
  imageForm.title = '';
  imageForm.from = '';
  imageForm.category = '';
  imageForm.tags = '';
  imageForm.author = '';
  imageForm.license = '';
  imageForm.resolution = '';
  imageForm.thumb = '';
}

function editImage(item) {
  imageForm.id = item.id;
  imageForm.url = item.url;
  imageForm.title = item.title || '';
  imageForm.from = item.from || '';
  imageForm.category = item.category || '';
  imageForm.tags = (item.tags || []).join(', ');
  imageForm.author = item.author || '';
  imageForm.license = item.license || '';
  imageForm.resolution = item.resolution || '';
  imageForm.thumb = item.thumb || '';
  window.scrollTo({ top: 0, behavior: 'smooth' });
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

/* ---------------- 用户 / API Key / 兑换码 ---------------- */

async function searchUsers() {
  users.page = 1;
  try {
    await loadUsers();
  } catch (err) {
    setError(err);
  }
}

async function changeUserPage(delta) {
  const next = users.page + delta;
  if (next < 1 || next > userPageCount.value) return;
  users.page = next;
  try {
    await loadUsers();
  } catch (err) {
    setError(err);
  }
}

async function updateUser(item) {
  busy.value = true;
  try {
    await adminFetch(`/api/admin/users/${encodeURIComponent(item.id)}`, {
      method: 'PUT',
      body: JSON.stringify({ plan: item.plan, status: item.status }),
    });
    flash('用户配置已更新');
    await loadUsers();
  } catch (err) {
    setError(err);
  } finally {
    busy.value = false;
  }
}

async function toggleUserStatus(item) {
  item.status = item.status === 'active' ? 'disabled' : 'active';
  await updateUser(item);
}

async function searchKeys() {
  keys.page = 1;
  try {
    await loadKeys();
  } catch (err) {
    setError(err);
  }
}

async function changeKeyPage(delta) {
  const next = keys.page + delta;
  if (next < 1 || next > keyPageCount.value) return;
  keys.page = next;
  try {
    await loadKeys();
  } catch (err) {
    setError(err);
  }
}

async function revokeKey(item) {
  if (!window.confirm(`撤销「${item.username}」的 API Key「${item.name}」？`)) return;
  busy.value = true;
  try {
    await adminFetch(`/api/admin/keys/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
    flash('API Key 已撤销');
    await loadKeys();
  } catch (err) {
    setError(err);
  } finally {
    busy.value = false;
  }
}

async function generateCodes() {
  busy.value = true;
  try {
    const data = await adminFetch('/api/admin/codes', {
      method: 'POST',
      body: JSON.stringify(codeForm),
    });
    generatedCodes.value = data.items;
    codes.status = 'unused';
    codes.page = 1;
    await loadCodes();
    flash(`已生成 ${data.items.length} 个兑换码`);
  } catch (err) {
    setError(err);
  } finally {
    busy.value = false;
  }
}

async function copyGeneratedCodes() {
  if (!generatedCodes.value.length) return;
  const ok = await copyToClipboard(generatedCodes.value.map((item) => item.code).join('\n'));
  if (ok) flash('兑换码已复制到剪贴板');
}

async function deleteCode(item) {
  if (!window.confirm(`删除兑换码 ${item.code}？`)) return;
  busy.value = true;
  try {
    await adminFetch(`/api/admin/codes/${encodeURIComponent(item.id)}`, { method: 'DELETE' });
    flash('兑换码已删除');
    await loadCodes();
  } catch (err) {
    setError(err);
  } finally {
    busy.value = false;
  }
}

async function changeCodePage(delta) {
  const next = codes.page + delta;
  if (next < 1 || next > codePageCount.value) return;
  codes.page = next;
  try {
    await loadCodes();
  } catch (err) {
    setError(err);
  }
}

async function reloadCodesByStatus() {
  codes.page = 1;
  try {
    await loadCodes();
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
    await loadNodeInfo();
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
          <span
            class="node-role-badge"
            :class="!nodeInfoReady ? 'pending' : nodeInfo.role === 'master' ? 'master' : 'edge'"
          >
            {{ !nodeInfoReady ? '识别中' : nodeInfo.role === 'master' ? '主控端' : '被控端' }}
          </span>
          <button class="tab-btn" :class="{ active: activeTab === 'overview' }" @click="switchTab('overview')">概览</button>
          <button class="tab-btn" :class="{ active: activeTab === 'quotes' }" @click="switchTab('quotes')">一言库</button>
          <button class="tab-btn" :class="{ active: activeTab === 'gallery' }" @click="switchTab('gallery')">图库</button>
          <button class="tab-btn" :class="{ active: activeTab === 'users' }" @click="switchTab('users')">用户</button>
          <button class="tab-btn" :class="{ active: activeTab === 'keys' }" @click="switchTab('keys')">密钥</button>
          <button class="tab-btn" :class="{ active: activeTab === 'codes' }" @click="switchTab('codes')">兑换码</button>
          <button class="tab-btn" :class="{ active: activeTab === 'ai' }" @click="switchTab('ai')">AI 通道</button>
          <button
            v-if="nodeInfoReady && nodeInfo.role === 'master'"
            class="tab-btn"
            :class="{ active: activeTab === 'upstream' }"
            @click="switchTab('upstream')"
          >
            上游节点
          </button>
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
          <div
            v-if="nodeInfoReady"
            class="node-role-panel"
            :class="nodeInfo.role === 'master' ? 'master' : 'edge'"
          >
            <div>
              <div class="node-role-title">
                {{ nodeInfo.role === 'master' ? '主控端' : '被控端' }}
                <span class="node-role-dot"></span>
              </div>
              <p class="node-role-desc">
                {{ nodeInfo.role === 'master'
                  ? '负责用户、API Key、套餐与额度，并调度多个上游节点。'
                  : '本节点只作为数据源，不管理用户与上游，由主控端统一调度。' }}
              </p>
            </div>
            <div class="node-role-meta">
              <span>节点：{{ nodeInfo.name || '未命名' }}</span>
              <span v-if="nodeInfo.role === 'master'">上游节点：{{ upstream.nodes.length }} 个</span>
              <span v-else>
                连接的主控：
                <a v-if="nodeInfo.master" :href="nodeInfo.master" target="_blank" rel="noreferrer">{{ nodeInfo.master }}</a>
                <span v-else>未配置</span>
              </span>
            </div>
          </div>

          <div class="admin-stats">
            <div class="stat-card"><div class="stat-value">{{ overview.quotes }}</div><div class="stat-label">自定义一言</div></div>
            <div class="stat-card"><div class="stat-value">{{ overview.images }}</div><div class="stat-label">壁纸 / 图库</div></div>
            <div class="stat-card"><div class="stat-value">{{ overview.providers }}</div><div class="stat-label">启用图源</div></div>
            <div class="stat-card"><div class="stat-value">{{ overview.users }}</div><div class="stat-label">注册用户</div></div>
            <div class="stat-card"><div class="stat-value">{{ overview.activeKeys }}</div><div class="stat-label">有效 API Key</div></div>
            <div class="stat-card"><div class="stat-value">{{ overview.unusedCodes }}</div><div class="stat-label">未使用兑换码</div></div>
            <div class="stat-card"><div class="stat-value" style="font-size: 1.05rem;">{{ overview.ai.mode }}</div><div class="stat-label">AI 模式</div></div>
            <div class="stat-card"><div class="stat-value" style="font-size: 1.05rem;">{{ overview.version }}</div><div class="stat-label">当前版本</div></div>
          </div>

          <div class="panel usage-panel" style="margin-top: 1.25rem;">
            <div class="home-section-title" style="margin-bottom: 0.35rem;">
              <h2>今日消耗估算</h2>
              <span style="font-size: 0.74rem; color: var(--muted);">
                {{ overview.usage.day }} · 今日 {{ formatNumber(overview.usage.requests) }} 次请求
              </span>
            </div>
            <p style="color: var(--muted); font-size: 0.76rem; margin-bottom: 1rem;">
              按当前请求结构估算的 Cloudflare 免费额度占用，实际以 Cloudflare 控制台账单为准。
            </p>

            <div class="usage-grid">
              <div v-for="row in usageRows" :key="row.label" class="usage-item">
                <div class="usage-head">
                  <span>{{ row.label }}</span>
                  <strong>{{ formatNumber(row.value) }} / {{ formatNumber(row.limit) }}</strong>
                </div>
                <div class="usage-bar">
                  <span :style="{ width: `${row.percent}%` }"></span>
                </div>
                <div class="usage-foot">
                  <span>{{ row.note }}</span>
                  <span>{{ row.percent }}%</span>
                </div>
              </div>
            </div>

            <div class="usage-tags">
              <span v-for="(count, name) in overview.usage.endpoints" :key="name" class="usage-tag">
                {{ endpointLabel(name) }} {{ formatNumber(count) }}
              </span>
              <span v-if="!Object.keys(overview.usage.endpoints || {}).length" class="usage-tag">今天还没有 API 请求</span>
            </div>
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
              <input v-model="quoteForm.from" class="form-input" placeholder="如：某部作品 / 诗名" />
            </div>
            <div class="form-group">
              <label class="form-label">作者</label>
              <input v-model="quoteForm.from_who" class="form-input" placeholder="如：佚名 / 苏轼" />
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">朝代 / 年代</label>
              <input v-model="quoteForm.dynasty" class="form-input" placeholder="如：北宋 / 现代" />
            </div>
            <div class="form-group">
              <label class="form-label">标签</label>
              <input v-model="quoteForm.tags" class="form-input" placeholder="逗号分隔，如：思念, 月亮" />
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">分类</label>
            <select v-model="quoteForm.type" class="form-input">
              <option v-for="item in types" :key="item[0]" :value="item[0]">{{ item[1] }}</option>
            </select>
          </div>
          <div class="form-group">
            <label class="form-label">赏析</label>
            <textarea
              v-model="quoteForm.appreciation"
              class="form-input"
              style="min-height: 90px;"
              placeholder="可选：解释句子含义、意象与情感"
            ></textarea>
          </div>
          <div class="form-group">
            <label class="form-label">出处与创作背景</label>
            <textarea
              v-model="quoteForm.background"
              class="form-input"
              style="min-height: 90px;"
              placeholder="可选：历史背景、作品背景、作者经历"
            ></textarea>
          </div>
          <div class="form-group">
            <label class="form-label">相关句子 ID</label>
            <input v-model="quoteForm.related" class="form-input" placeholder="逗号分隔，可从右侧列表的 ID 复制" />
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
              placeholder="每行一条：句子|出处|作者|分类|朝代|标签&#10;示例：但愿人长久，千里共婵娟|水调歌头|苏轼|i|北宋|思念,月亮&#10;后三列可省略，分类默认 e（原创）"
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
            <thead><tr><th>ID</th><th>内容</th><th>出处</th><th>分类</th><th>操作</th></tr></thead>
            <tbody>
              <tr v-for="item in quotes.items" :key="item.id">
                <td class="mono" style="font-size: 0.66rem; color: var(--muted);" :title="item.id">{{ item.id }}</td>
                <td class="quote-cell">{{ item.text }}</td>
                <td style="font-size: 0.78rem; color: var(--muted);">
                  {{ item.from || '-' }}<br>{{ item.from_who || '' }}
                  <span v-if="item.dynasty">· {{ item.dynasty }}</span>
                </td>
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
          <h2 class="panel-title">{{ imageForm.id ? '编辑壁纸' : '添加壁纸' }}（{{ images.total }}）</h2>
          <div class="form-group">
            <label class="form-label">图片 URL <span class="required-marker">(必需)</span></label>
            <input v-model="imageForm.url" class="form-input" placeholder="https://..." />
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">标题</label>
              <input v-model="imageForm.title" class="form-input" placeholder="壁纸标题" />
            </div>
            <div class="form-group">
              <label class="form-label">分类</label>
              <input v-model="imageForm.category" class="form-input" placeholder="如：自然 / 城市 / 极简" />
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">作者</label>
              <input v-model="imageForm.author" class="form-input" placeholder="摄影师 / 插画师" />
            </div>
            <div class="form-group">
              <label class="form-label">来源</label>
              <input v-model="imageForm.from" class="form-input" placeholder="如：自建图库 / Unsplash" />
            </div>
          </div>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">标签</label>
              <input v-model="imageForm.tags" class="form-input" placeholder="逗号分隔，如：山, 雾" />
            </div>
            <div class="form-group">
              <label class="form-label">分辨率</label>
              <input v-model="imageForm.resolution" class="form-input" placeholder="如：3840x2160" />
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">授权说明</label>
            <input v-model="imageForm.license" class="form-input" placeholder="如：CC0 / 已获作者授权 / 仅限个人使用" />
          </div>
          <div class="form-group">
            <label class="form-label">缩略图 URL</label>
            <input v-model="imageForm.thumb" class="form-input" placeholder="可选，留空使用原图" />
          </div>
          <div style="display: flex; gap: 0.6rem;">
            <button class="btn" :disabled="busy" @click="addImage">{{ imageForm.id ? '保存修改' : '添加壁纸' }}</button>
            <button v-if="imageForm.id" class="btn btn-secondary" @click="resetImageForm">取消编辑</button>
          </div>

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
                <div class="image-from">{{ item.category || '未分类' }} · {{ item.author || item.from || '-' }}</div>
              </div>
              <div style="display: flex; gap: 0.35rem; margin: 0 0.6rem 0.6rem;">
                <button class="btn btn-secondary btn-sm" @click="editImage(item)">编辑</button>
                <button class="btn btn-warning btn-sm" @click="deleteImage(item)">删除</button>
              </div>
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

      <!-- 用户 -->
      <div v-show="activeTab === 'users'">
        <div class="panel">
          <h2 class="panel-title">
            <span>注册用户（{{ users.total }}）</span>
            <span class="muted" style="font-size: 0.72rem;">修改套餐后立即生效</span>
          </h2>
          <div class="admin-toolbar">
            <input v-model="users.q" class="form-input" placeholder="搜索用户名 / 邮箱" @keydown.enter="searchUsers" />
            <button class="btn btn-secondary btn-sm" @click="searchUsers">搜索</button>
          </div>

          <div v-if="!users.items.length" class="empty-state">暂无注册用户</div>
          <table v-else class="admin-table">
            <thead><tr><th>用户</th><th>套餐</th><th>Key</th><th>状态</th><th>注册时间</th><th>操作</th></tr></thead>
            <tbody>
              <tr v-for="item in users.items" :key="item.id">
                <td>
                  {{ item.username }}
                  <br />
                  <span style="font-size: 0.72rem; color: var(--muted);">{{ item.email || '未绑定邮箱' }}</span>
                </td>
                <td>
                  <select
                    v-model="item.plan"
                    class="form-input"
                    style="padding: 0.35rem 0.45rem; font-size: 0.78rem; min-width: 92px;"
                    @change="updateUser(item)"
                  >
                    <option value="free">免费版</option>
                    <option value="basic">基础版</option>
                    <option value="pro">专业版</option>
                  </select>
                </td>
                <td>{{ item.keyCount }}</td>
                <td>{{ item.status === 'active' ? '正常' : '已停用' }}</td>
                <td style="font-size: 0.76rem; color: var(--muted);">{{ formatTime(item.createdAt) }}</td>
                <td>
                  <button class="btn btn-secondary btn-sm" :disabled="busy" @click="toggleUserStatus(item)">
                    {{ item.status === 'active' ? '停用' : '启用' }}
                  </button>
                </td>
              </tr>
            </tbody>
          </table>

          <div v-if="users.total > users.size" class="pager">
            <button class="btn btn-secondary btn-sm" :disabled="users.page <= 1" @click="changeUserPage(-1)">上一页</button>
            <span class="muted">{{ users.page }} / {{ userPageCount }}</span>
            <button class="btn btn-secondary btn-sm" :disabled="users.page >= userPageCount" @click="changeUserPage(1)">下一页</button>
          </div>
        </div>
      </div>

      <!-- API Key -->
      <div v-show="activeTab === 'keys'">
        <div class="panel">
          <h2 class="panel-title">
            <span>API Keys（{{ keys.total }}）</span>
            <span class="muted" style="font-size: 0.72rem;">完整 Key 仅用户创建时可见</span>
          </h2>
          <div class="admin-toolbar">
            <input v-model="keys.q" class="form-input" placeholder="搜索用户名 / Key 名称 / 前缀" @keydown.enter="searchKeys" />
            <button class="btn btn-secondary btn-sm" @click="searchKeys">搜索</button>
          </div>

          <div v-if="!keys.items.length" class="empty-state">暂无 API Key</div>
          <table v-else class="admin-table">
            <thead><tr><th>用户</th><th>名称</th><th>前缀</th><th>套餐</th><th>状态</th><th>创建时间</th><th>操作</th></tr></thead>
            <tbody>
              <tr v-for="item in keys.items" :key="item.id">
                <td>{{ item.username }}</td>
                <td>{{ item.name }}</td>
                <td class="mono" style="font-size: 0.72rem; color: var(--accent);">{{ item.prefix }}…</td>
                <td>{{ item.plan }}</td>
                <td>{{ item.revoked ? '已撤销' : '可用' }}</td>
                <td style="font-size: 0.76rem; color: var(--muted);">{{ formatTime(item.createdAt) }}</td>
                <td>
                  <button
                    v-if="!item.revoked"
                    class="btn btn-warning btn-sm"
                    :disabled="busy"
                    @click="revokeKey(item)"
                  >
                    撤销
                  </button>
                  <span v-else class="muted" style="font-size: 0.74rem;">{{ formatTime(item.revokedAt) }}</span>
                </td>
              </tr>
            </tbody>
          </table>

          <div v-if="keys.total > keys.size" class="pager">
            <button class="btn btn-secondary btn-sm" :disabled="keys.page <= 1" @click="changeKeyPage(-1)">上一页</button>
            <span class="muted">{{ keys.page }} / {{ keyPageCount }}</span>
            <button class="btn btn-secondary btn-sm" :disabled="keys.page >= keyPageCount" @click="changeKeyPage(1)">下一页</button>
          </div>
        </div>
      </div>

      <!-- 兑换码 -->
      <div v-show="activeTab === 'codes'" class="admin-grid">
        <div class="panel">
          <h2 class="panel-title">生成兑换码</h2>
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">套餐</label>
              <select v-model="codeForm.plan" class="form-input">
                <option value="basic">基础版</option>
                <option value="pro">专业版</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">有效天数</label>
              <input v-model.number="codeForm.days" type="number" min="1" max="3650" class="form-input" />
            </div>
          </div>
          <div class="form-group">
            <label class="form-label">生成数量（最多 50）</label>
            <input v-model.number="codeForm.count" type="number" min="1" max="50" class="form-input" />
          </div>
          <button class="btn" :disabled="busy" @click="generateCodes">生成</button>

          <div v-if="generatedCodes.length" class="notice" style="margin-top: 1.25rem;">
            <div class="notice-title">本次生成 {{ generatedCodes.length }} 个</div>
            <pre class="result-json" style="max-height: 240px;">{{ generatedCodes.map((item) => item.code).join('\n') }}</pre>
            <button class="btn btn-secondary btn-sm" style="margin-top: 0.6rem;" @click="copyGeneratedCodes">复制全部</button>
          </div>

          <p class="settings-hint">
            兑换码用于线下购买后开通套餐，不接入在线支付。用户在同套餐有效期内兑换会自动叠加时长。
          </p>
        </div>

        <div class="panel">
          <h2 class="panel-title">兑换码列表（{{ codes.total }}）</h2>
          <div class="admin-toolbar">
            <select v-model="codes.status" class="form-input" style="flex: 1;" @change="reloadCodesByStatus">
              <option value="">全部</option>
              <option value="unused">未使用</option>
              <option value="used">已使用</option>
            </select>
            <button class="btn btn-secondary btn-sm" @click="reloadCodesByStatus">刷新</button>
          </div>

          <div v-if="!codes.items.length" class="empty-state">暂无兑换码</div>
          <table v-else class="admin-table">
            <thead><tr><th>兑换码</th><th>套餐</th><th>天数</th><th>状态</th><th>使用人</th><th>创建时间</th><th>操作</th></tr></thead>
            <tbody>
              <tr v-for="item in codes.items" :key="item.id">
                <td class="mono" style="font-size: 0.72rem; color: var(--accent);">{{ item.code }}</td>
                <td>{{ item.planName }}</td>
                <td>{{ item.days }}</td>
                <td>{{ item.used ? '已使用' : '未使用' }}</td>
                <td style="font-size: 0.76rem;">{{ item.used ? item.usedByUsername || '-' : '-' }}</td>
                <td style="font-size: 0.74rem; color: var(--muted);">{{ formatTime(item.createdAt) }}</td>
                <td>
                  <button class="btn btn-warning btn-sm" :disabled="busy" @click="deleteCode(item)">删除</button>
                </td>
              </tr>
            </tbody>
          </table>

          <div v-if="codes.total > codes.size" class="pager">
            <button class="btn btn-secondary btn-sm" :disabled="codes.page <= 1" @click="changeCodePage(-1)">上一页</button>
            <span class="muted">{{ codes.page }} / {{ codePageCount }}</span>
            <button class="btn btn-secondary btn-sm" :disabled="codes.page >= codePageCount" @click="changeCodePage(1)">下一页</button>
          </div>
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

      <!-- 上游节点 -->
      <div v-show="activeTab === 'upstream'" class="upstream-layout">
        <div class="panel">
          <div class="panel-head-row">
            <h2 class="panel-title">上游节点</h2>
            <button class="btn btn-secondary btn-sm" @click="addUpstreamNode">添加节点</button>
          </div>
          <p class="muted" style="font-size: 0.78rem; line-height: 1.7; margin-bottom: 1rem;">
            主站继续校验 API Key 和每日额度，按优先级依次请求上游节点，失败时自动尝试下一个，最后回退本地。
            Key / Token 留空表示保持原值。
          </p>

          <div class="form-row">
            <div class="form-group">
              <label class="form-label">启用上游</label>
              <select v-model="upstream.enabled" class="form-input">
                <option :value="false">关闭：只使用本地数据</option>
                <option :value="true">开启：允许转发到上游</option>
              </select>
            </div>
            <div class="form-group">
              <label class="form-label">代理模式</label>
              <select v-model="upstream.mode" class="form-input">
                <option value="fallback">本地优先：本地为空或找不到时用上游</option>
                <option value="always">上游优先：先请求上游，失败后回退本地</option>
              </select>
            </div>
          </div>

          <div v-if="!upstream.nodes.length" class="empty-state">还没有上游节点，点击右上角添加。</div>
          <div v-else class="upstream-node-list">
            <div v-for="(node, index) in upstream.nodes" :key="node.id || index" class="upstream-node-card">
              <div class="upstream-node-head">
                <div class="upstream-node-title">
                  <span class="node-index">#{{ index + 1 }}</span>
                  <input v-model="node.name" class="form-input node-name-input" placeholder="节点名称" />
                  <label class="mini-toggle">
                    <input v-model="node.enabled" type="checkbox" />启用
                  </label>
                </div>
                <button class="btn btn-warning btn-sm" @click="removeUpstreamNode(index)">删除</button>
              </div>

              <div class="form-group">
                <label class="form-label">上游地址</label>
                <input v-model="node.baseUrl" class="form-input" placeholder="https://api2.example.com" />
              </div>

              <div class="form-row">
                <div class="form-group">
                  <label class="form-label">优先级</label>
                  <input v-model.number="node.priority" type="number" min="1" class="form-input" />
                </div>
                <div class="form-group">
                  <label class="form-label">备注</label>
                  <input v-model="node.note" class="form-input" placeholder="如：香港节点 / 备用线路" />
                </div>
              </div>

              <div class="form-row">
                <div class="form-group">
                  <label class="form-label">上游 Token</label>
                  <input
                    v-model="node.token"
                    type="password"
                    class="form-input"
                    :placeholder="node.hasToken ? `已配置 ${node.tokenHint}，留空保持不变` : '服务端 X-Upstream-Token'"
                  />
                  <label v-if="node.hasToken" class="mini-toggle" style="margin-top: 0.35rem;">
                    <input v-model="node.clearToken" type="checkbox" />清除已有 Token
                  </label>
                </div>
                <div class="form-group">
                  <label class="form-label">上游 API Key</label>
                  <input
                    v-model="node.apiKey"
                    type="password"
                    class="form-input"
                    :placeholder="node.hasApiKey ? `已配置 ${node.apiKeyHint}，留空保持不变` : '可选，壁纸接口鉴权'"
                  />
                  <label v-if="node.hasApiKey" class="mini-toggle" style="margin-top: 0.35rem;">
                    <input v-model="node.clearApiKey" type="checkbox" />清除已有 Key
                  </label>
                </div>
              </div>
            </div>
          </div>

          <button class="btn" :disabled="busy" @click="saveUpstream">保存全部节点</button>
        </div>

        <div class="panel">
          <div class="panel-head-row">
            <h2 class="panel-title">节点状态与消耗</h2>
            <button class="btn btn-secondary btn-sm" :disabled="nodeStatsLoading" @click="loadNodeStats">
              {{ nodeStatsLoading ? '刷新中…' : '刷新' }}
            </button>
          </div>
          <p class="muted" style="font-size: 0.76rem; line-height: 1.7; margin-bottom: 1rem;">
            被控端的今日请求、KV 读取和 Durable Object 消耗会在这里汇总显示。
          </p>

          <div v-if="nodeStats.length" class="node-summary">
            <div class="node-summary-item">
              <span>节点总数</span>
              <strong>{{ nodeStats.length }}</strong>
            </div>
            <div class="node-summary-item good">
              <span>在线</span>
              <strong>{{ onlineNodes }}</strong>
            </div>
            <div class="node-summary-item" :class="{ danger: onlineNodes < nodeStats.length }">
              <span>离线</span>
              <strong>{{ nodeStats.length - onlineNodes }}</strong>
            </div>
            <div class="node-summary-item accent">
              <span>今日请求合计</span>
              <strong>{{ formatNumber(totalNodeRequests) }}</strong>
            </div>
          </div>

          <div v-if="nodeStatsLoading && !nodeStats.length" class="empty-state">
            <span class="loading"></span> 正在读取节点状态…
          </div>
          <div v-else-if="!nodeStats.length" class="empty-state">暂无上游节点</div>
          <div v-else class="node-stat-list">
            <div
              v-for="item in nodeStats"
              :key="item.id"
              class="node-stat-card"
              :class="{ offline: !item.stats.online }"
            >
              <div class="node-stat-head">
                <div class="node-stat-name">
                  <span class="status-dot" :class="item.stats.online ? 'ok' : 'bad'"></span>
                  <strong>{{ item.name }}</strong>
                  <span class="node-stat-url">{{ item.baseUrl }}</span>
                </div>
                <span class="node-state" :class="item.stats.online ? 'online' : 'offline'">
                  <span class="status-dot" :class="item.stats.online ? 'ok' : 'bad'"></span>
                  {{ item.stats.online ? '在线' : '离线' }}
                </span>
              </div>

              <div v-if="item.stats.online" class="node-metrics">
                <div>
                  <span>今日请求</span>
                  <strong>{{ formatNumber(item.stats.usage?.dayCount) }}</strong>
                </div>
                <div>
                  <span>KV 读取</span>
                  <strong>{{ formatNumber(item.stats.estimate?.kvReads) }}</strong>
                </div>
                <div>
                  <span>DO 请求</span>
                  <strong>{{ formatNumber(item.stats.estimate?.doRequests) }}</strong>
                </div>
                <div>
                  <span>句子 / 图片</span>
                  <strong>{{ formatNumber(item.stats.quotes) }} / {{ formatNumber(item.stats.images) }}</strong>
                </div>
              </div>
              <p v-else class="node-error">{{ item.stats.error || '连接失败' }}</p>

              <div v-if="item.stats.online" class="node-stat-meta">
                <span>角色：{{ item.stats.role === 'edge' ? '被控端' : '主控端' }}</span>
                <span>版本：{{ item.stats.version }}</span>
                <span>读取时间：{{ formatTime(item.stats.checked_at) }}</span>
              </div>
            </div>
          </div>

          <ol class="upstream-steps" style="margin-top: 1.25rem;">
            <li>在第二套部署创建 API Key，套餐建议选高额度。</li>
            <li>把第二套地址填入节点，例如 <code>https://api2.example.com</code>。</li>
            <li>填入上游 Token 或 API Key；多个节点按优先级依次尝试。</li>
            <li>保存后最多 30 秒生效，可在右侧查看节点状态与今日消耗。</li>
          </ol>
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

.usage-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 0.9rem;
}

.usage-item {
  background: var(--bg);
  border: 1px solid var(--rule);
  border-radius: 10px;
  padding: 0.85rem 0.95rem;
}

.usage-head {
  display: flex;
  align-items: baseline;
  justify-content: space-between;
  gap: 0.6rem;
  font-size: 0.78rem;
  color: var(--muted);
}

.usage-head strong {
  color: var(--ink);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.74rem;
  font-weight: 600;
}

.usage-bar {
  height: 7px;
  margin: 0.6rem 0 0.45rem;
  border-radius: 999px;
  background: color-mix(in srgb, var(--muted) 16%, transparent);
  overflow: hidden;
}

.usage-bar span {
  display: block;
  height: 100%;
  border-radius: inherit;
  background: linear-gradient(90deg, var(--accent), var(--accent3));
  transition: width 0.35s ease;
}

.usage-foot {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  font-size: 0.68rem;
  color: var(--muted);
}

.usage-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-top: 0.9rem;
}

.usage-tag {
  font-size: 0.7rem;
  color: var(--muted);
  border: 1px solid var(--rule);
  border-radius: 999px;
  padding: 0.18rem 0.55rem;
  background: color-mix(in srgb, var(--bg2) 70%, transparent);
}

.upstream-steps {
  margin: 0;
  padding-left: 1.15rem;
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
  color: var(--muted);
  font-size: 0.78rem;
  line-height: 1.7;
}

.upstream-steps li::marker {
  color: var(--accent);
  font-weight: 700;
}

.upstream-steps code {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.72rem;
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 8%, transparent);
  border-radius: 4px;
  padding: 0.08rem 0.3rem;
}

/* ---------- 节点角色 ---------- */

.panel-head-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  margin-bottom: 0.5rem;
}

.panel-head-row .panel-title {
  margin-bottom: 0;
}

.node-role-badge {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  padding: 0.26rem 0.62rem;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 600;
  letter-spacing: 0.02em;
  border: 1px solid transparent;
  margin-right: 0.45rem;
  white-space: nowrap;
}

.node-role-badge.master {
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 12%, transparent);
  border-color: color-mix(in srgb, var(--accent) 32%, transparent);
}

.node-role-badge.edge {
  color: var(--accent3);
  background: color-mix(in srgb, var(--accent3) 12%, transparent);
  border-color: color-mix(in srgb, var(--accent3) 32%, transparent);
}

.node-role-badge.pending {
  color: var(--muted);
  background: color-mix(in srgb, var(--muted) 10%, transparent);
  border-color: var(--rule);
}

.node-role-panel {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  padding: 1rem 1.15rem;
  border-radius: 14px;
  border: 1px solid var(--rule);
  background:
    radial-gradient(circle at 0% 0%, color-mix(in srgb, var(--accent) 16%, transparent), transparent 62%),
    var(--bg2);
  margin-bottom: 1.25rem;
}

.node-role-panel.edge {
  background:
    radial-gradient(circle at 0% 0%, color-mix(in srgb, var(--accent3) 16%, transparent), transparent 62%),
    var(--bg2);
}

.node-role-title {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  font-weight: 700;
  font-size: 0.95rem;
}

.node-role-dot {
  width: 8px;
  height: 8px;
  border-radius: 50%;
  background: var(--success);
  box-shadow: 0 0 0 4px color-mix(in srgb, var(--success) 18%, transparent);
}

.node-role-desc {
  margin: 0.4rem 0 0;
  font-size: 0.78rem;
  line-height: 1.7;
  color: var(--muted);
  max-width: 62ch;
}

.node-role-meta {
  display: flex;
  flex-direction: column;
  gap: 0.28rem;
  font-size: 0.75rem;
  color: var(--muted);
  max-width: 320px;
}

.node-role-meta a {
  color: var(--accent);
  word-break: break-all;
}

/* ---------- 多节点上游 ---------- */

.upstream-layout {
  display: grid;
  grid-template-columns: minmax(0, 1.12fr) minmax(0, 1fr);
  gap: 1.1rem;
  align-items: start;
}

@media (max-width: 980px) {
  .upstream-layout {
    grid-template-columns: 1fr;
  }
}

.upstream-node-list {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
  margin-bottom: 1rem;
}

.upstream-node-card {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
  padding: 0.9rem 1rem;
  border: 1px solid var(--rule);
  border-radius: 12px;
  background: var(--bg);
}

.upstream-node-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  flex-wrap: wrap;
}

.upstream-node-title {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex: 1;
  min-width: 0;
}

.node-index {
  flex: none;
  padding: 0.16rem 0.42rem;
  border-radius: 6px;
  font-size: 0.7rem;
  font-weight: 700;
  color: var(--accent);
  background: color-mix(in srgb, var(--accent) 10%, transparent);
}

.node-name-input {
  max-width: 220px;
}

.node-stat-list {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
}

.node-stat-card {
  padding: 0.85rem 1rem;
  border: 1px solid var(--rule);
  border-radius: 12px;
  background: var(--bg);
  transition: border-color 0.2s ease;
}

.node-stat-card.offline {
  border-color: color-mix(in srgb, var(--error) 34%, var(--rule));
}

.node-stat-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  flex-wrap: wrap;
}

.node-stat-name {
  display: flex;
  align-items: center;
  gap: 0.15rem;
  font-size: 0.84rem;
  min-width: 0;
}

.node-stat-url {
  margin-left: 0.45rem;
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.68rem;
  color: var(--muted);
  word-break: break-all;
}

.node-state {
  display: inline-flex;
  align-items: center;
  gap: 0.1rem;
  flex: none;
  padding: 0.14rem 0.58rem;
  border: 1px solid var(--rule);
  border-radius: 999px;
  font-size: 0.68rem;
  font-weight: 600;
  color: var(--muted);
}

.node-state .status-dot {
  margin: 0 0.2rem 0 0;
}

.node-state.online {
  color: var(--success);
  border-color: color-mix(in srgb, var(--success) 40%, transparent);
  background: color-mix(in srgb, var(--success) 12%, transparent);
}

.node-state.offline {
  color: var(--error);
  border-color: color-mix(in srgb, var(--error) 40%, transparent);
  background: color-mix(in srgb, var(--error) 12%, transparent);
}

.node-summary {
  display: grid;
  grid-template-columns: repeat(4, minmax(0, 1fr));
  gap: 0.5rem;
  margin-bottom: 0.9rem;
  padding: 0.7rem;
  border: 1px solid var(--rule);
  border-radius: 12px;
  background: var(--bg);
}

@media (max-width: 560px) {
  .node-summary {
    grid-template-columns: repeat(2, minmax(0, 1fr));
  }
}

.node-summary-item {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  padding: 0.35rem 0.45rem;
  border-radius: 8px;
  background: var(--bg2);
  font-size: 0.68rem;
  color: var(--muted);
}

.node-summary-item strong {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 1.05rem;
  color: var(--ink);
  line-height: 1.15;
}

.node-summary-item.good strong {
  color: var(--success);
}

.node-summary-item.danger strong {
  color: var(--error);
}

.node-summary-item.accent strong {
  color: var(--accent);
}

.node-metrics {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.5rem;
  margin-top: 0.7rem;
}

.node-metrics > div {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  padding: 0.45rem 0.6rem;
  border-radius: 8px;
  background: var(--bg2);
  font-size: 0.68rem;
  color: var(--muted);
}

.node-metrics strong {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.82rem;
  color: var(--ink);
}

.node-stat-meta {
  display: flex;
  flex-wrap: wrap;
  gap: 0.65rem;
  margin-top: 0.6rem;
  font-size: 0.68rem;
  color: var(--muted);
}

.node-error {
  margin: 0.6rem 0 0;
  font-size: 0.72rem;
  color: var(--error);
}

.status-dot.bad {
  background: var(--error);
}
</style>
