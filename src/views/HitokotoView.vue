<script setup>
import { computed, onMounted, ref } from 'vue';
import CodeExamples from '../components/CodeExamples.vue';
import { copyToClipboard } from '../lib/utils';

const categories = [
  { id: 'a', name: '动画' },
  { id: 'b', name: '漫画' },
  { id: 'c', name: '游戏' },
  { id: 'd', name: '文学' },
  { id: 'e', name: '原创' },
  { id: 'f', name: '来自网络' },
  { id: 'g', name: '其他' },
  { id: 'h', name: '影视' },
  { id: 'i', name: '诗词' },
  { id: 'j', name: '网易云' },
  { id: 'k', name: '哲学' },
  { id: 'l', name: '抖机灵' },
];

const typeNames = Object.fromEntries(categories.map((c) => [c.id, c.name]));
const selected = ref([]);
const quote = ref(null);
const loading = ref(false);
const error = ref('');
const history = ref([]);
const copied = ref(false);
const showRaw = ref(false);
const stats = ref({ customCount: 0, mode: 'mix' });
const source = ref('');
let copyTimer = null;

const modeLabel = computed(
  () => ({ mix: '混合', custom: '仅自定义', remote: '仅远程' })[stats.value.mode] || stats.value.mode
);

const previewUrl = computed(() => {
  const params = new URLSearchParams();
  selected.value.forEach((c) => params.append('c', c));
  if (source.value) params.set('source', source.value);
  params.set('encode', 'json');
  return `/api/hitokoto?${params.toString()}`;
});

const sourceText = computed(() => {
  if (!quote.value) return '';
  const parts = [];
  if (quote.value.from) parts.push(`《${quote.value.from}》`);
  if (quote.value.from_who) parts.push(quote.value.from_who);
  return parts.join(' · ');
});

function toggleCategory(id) {
  const index = selected.value.indexOf(id);
  if (index >= 0) {
    selected.value.splice(index, 1);
  } else {
    selected.value.push(id);
  }
}

async function fetchQuote() {
  if (loading.value) return;
  loading.value = true;
  error.value = '';
  try {
    const res = await fetch(previewUrl.value, { headers: { Accept: 'application/json' } });
    const data = await res.json();
    if (!res.ok) {
      throw new Error(data.message || `请求失败（${res.status}）`);
    }
    if (typeof data.hitokoto !== 'string') {
      throw new Error('上游返回格式异常');
    }
    quote.value = data;
    history.value = [data, ...history.value].slice(0, 6);
  } catch (err) {
    error.value = err.message || '请求失败';
  } finally {
    loading.value = false;
  }
}

async function loadStats() {
  try {
    const res = await fetch('/api/hitokoto/stats');
    const data = await res.json();
    if (res.ok && data.data) stats.value = data.data;
  } catch {
    /* 忽略统计失败 */
  }
}

async function copyQuote() {
  if (!quote.value) return;
  const ok = await copyToClipboard(quote.value.hitokoto);
  if (!ok) return;
  copied.value = true;
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => {
    copied.value = false;
  }, 1500);
}

function useHistory(item) {
  quote.value = item;
  showRaw.value = false;
}

onMounted(() => {
  loadStats();
  fetchQuote();
});

const codeTabs = [
  {
    key: 'curl',
    label: 'cURL',
    labelText: '命令行调用',
    code: `# 随机一言（JSON）
curl "https://api.inumc.dpdns.org/api/hitokoto?encode=json"

# 指定分类：a=动画 d=文学 i=诗词（可组合）
curl "https://api.inumc.dpdns.org/api/hitokoto?c=a&c=d&encode=json"

# 纯文本
curl "https://api.inumc.dpdns.org/api/hitokoto?encode=text"`,
  },
  {
    key: 'fetch',
    label: 'JavaScript',
    labelText: '浏览器端 fetch',
    code: `const res = await fetch(
  'https://api.inumc.dpdns.org/api/hitokoto?c=a&c=d&encode=json'
);
const data = await res.json();
console.log(data.hitokoto);   // 句子
console.log(data.from);       // 出处
console.log(data.from_who);   // 作者`,
  },
  {
    key: 'python',
    label: 'Python',
    labelText: 'Python requests',
    code: `import requests

r = requests.get(
    'https://api.inumc.dpdns.org/api/hitokoto',
    params={'c': ['a', 'd'], 'encode': 'json'},
    timeout=10,
)
data = r.json()
print(data['hitokoto'], '——', data.get('from', ''))`,
  },
  {
    key: 'dom',
    label: 'HTML',
    labelText: '直接展示到网页',
    code: `<p id="hitokoto"></p>
<script>
fetch('https://api.inumc.dpdns.org/api/hitokoto?encode=json')
  .then((r) => r.json())
  .then((data) => {
    document.getElementById('hitokoto').textContent =
      data.hitokoto + ' —— ' + (data.from || '');
  });
<\/script>`,
  },
];
</script>

<template>
  <div class="container">
    <header class="page-header">
      <span class="header-badge">Hitokoto API</span>
      <h1>随机一言</h1>
      <p>
        随机抽取一句台词、诗词或热评，支持 12 个分类自由组合。<br>
        <span style="color: var(--accent2);">当前自定义库 {{ stats.customCount }} 条 · 模式：{{ modeLabel }}</span>
      </p>
    </header>

    <div class="hitokoto-layout">
      <div class="panel">
        <h2 class="panel-title">请求配置</h2>

        <div class="form-group">
          <label class="form-label">来源</label>
          <select v-model="source" class="form-input">
            <option value="">跟随后台设置（{{ modeLabel }}）</option>
            <option value="mix">混合：自定义 + 远程</option>
            <option value="custom">仅自定义库</option>
            <option value="remote">仅远程一言</option>
          </select>
        </div>

        <div class="form-group">
          <label class="form-label">分类（可多选，不选则全部）</label>
          <div class="category-grid">
            <button
              v-for="item in categories"
              :key="item.id"
              class="category-chip"
              :class="{ active: selected.includes(item.id) }"
              type="button"
              @click="toggleCategory(item.id)"
            >
              {{ item.name }}
            </button>
          </div>
        </div>

        <div class="form-group">
          <label class="form-label">请求地址</label>
          <div class="request-preview">{{ previewUrl }}</div>
        </div>

        <button class="btn" style="width: 100%;" :disabled="loading" @click="fetchQuote">
          <span v-if="loading" class="loading"></span>
          {{ loading ? '加载中…' : '来一句' }}
        </button>

        <div class="form-group" style="margin-top: 1.25rem; margin-bottom: 0;">
          <label class="form-label">最近获取</label>
          <div v-if="history.length" class="history-list">
            <div v-for="(item, index) in history" :key="item.uuid || index" class="history-item" @click="useHistory(item)">
              <span>{{ item.hitokoto }}</span>
              <span class="history-from">{{ item.from || '佚名' }}</span>
            </div>
          </div>
          <div v-else class="empty-state" style="padding: 1rem;">还没有记录，点击「来一句」开始</div>
        </div>
      </div>

      <div class="panel">
        <h2 class="panel-title">
          <span>返回结果</span>
          <span v-if="quote" style="display: inline-flex; gap: 0.35rem; align-items: center;">
            <span class="mode-badge">{{ quote.source === 'custom' ? '自定义' : '远程' }}</span>
            <span class="mode-badge">{{ typeNames[quote.type] || quote.type || '未分类' }}</span>
          </span>
        </h2>

        <div v-if="error" class="quote-error">{{ error }}</div>

        <div v-if="quote" class="quote-card">
          <p class="quote-text">{{ quote.hitokoto }}</p>
          <div class="quote-meta">
            <span v-if="sourceText" class="quote-from">{{ sourceText }}</span>
            <span v-else class="quote-from">佚名</span>
            <span v-if="quote.created_at" style="opacity: 0.7;">· ID {{ quote.id }}</span>
          </div>
          <div class="quote-actions">
            <button class="btn btn-sm" :disabled="loading" @click="fetchQuote">换一句</button>
            <router-link v-if="quote.uuid" class="btn btn-sm btn-secondary" :to="`/quote/${quote.uuid}`">
              查看详情
            </router-link>
            <button class="btn btn-sm btn-secondary" @click="copyQuote">{{ copied ? '已复制' : '复制句子' }}</button>
            <button class="btn btn-sm btn-secondary" @click="showRaw = !showRaw">
              {{ showRaw ? '收起 JSON' : '查看 JSON' }}
            </button>
          </div>
        </div>

        <div v-else-if="loading" class="quote-card">
          <div class="quote-loading"><span class="loading"></span> 正在获取一言…</div>
        </div>

        <div v-else-if="!error" class="empty-state">点击左侧「来一句」获取随机一言</div>

        <pre v-if="showRaw && quote" class="result-json">{{ JSON.stringify(quote, null, 2) }}</pre>

        <div class="notice" style="margin-bottom: 0;">
          <div class="notice-title">分类参数</div>
          <p style="color: var(--muted); font-size: 0.82rem;">
            使用 <code>c</code> 参数传递分类，可重复：<code>?c=a&amp;c=d&amp;encode=json</code>。
            支持 <code>encode=json|text|js</code>，默认返回 JSON。<br>
            自定义库可在 <router-link to="/admin" style="color: var(--accent);">后台管理 → 一言库</router-link> 维护。
          </p>
        </div>
      </div>
    </div>

    <CodeExamples :tabs="codeTabs" tip="提示：接口不缓存结果，每次请求都会随机返回；如需固定分类，追加多个 <code>c</code> 参数即可。" />
  </div>
</template>
