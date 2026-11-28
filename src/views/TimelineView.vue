<script setup>
import { computed, onMounted, ref } from 'vue';
import CodeExamples from '../components/CodeExamples.vue';
import { copyToClipboard } from '../lib/utils';
import { API_BASE, providers as defaultProviders } from '../data/timeline';

const providers = ref(defaultProviders.map((item) => ({ ...item })));
const provider = ref('timeline');
const endpoint = ref('random');
const format = ref('json');
const cateVersion = ref('v2');
const state = ref({ type: 'idle' });
const imgError = ref(false);
const copied = ref(false);
let copyTimer = null;

const previewUrl = computed(() => {
  if (provider.value === 'custom') {
    const query = format.value === 'json' ? '?json=1' : '';
    if (endpoint.value === 'cate') return `/api/images/cate/${cateVersion.value}`;
    return `/api/images/${endpoint.value}${query}`;
  }
  if (endpoint.value === 'cate') {
    return `${API_BASE}/${provider.value}/cate/${cateVersion.value}`;
  }
  const suffix = format.value === 'json' ? '?json=1' : '';
  return `${API_BASE}/${provider.value}/${endpoint.value}${suffix}`;
});

async function loadProviders() {
  try {
    const res = await fetch('/api/timeline/providers');
    const data = await res.json();
    if (res.ok && Array.isArray(data.data?.providers) && data.data.providers.length) {
      providers.value = data.data.providers;
      if (!providers.value.some((item) => item.id === provider.value)) {
        provider.value = providers.value[0].id;
      }
    }
  } catch {
    /* 使用内置图源列表 */
  }
}

onMounted(loadProviders);

function setEndpoint(value) {
  endpoint.value = value;
}

async function copyUrl() {
  const absolute = previewUrl.value.startsWith('/')
    ? `${window.location.origin}${previewUrl.value}`
    : previewUrl.value;
  const ok = await copyToClipboard(absolute);
  if (!ok) return;
  copied.value = true;
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => {
    copied.value = false;
  }, 1500);
}

async function execute() {
  imgError.value = false;

  if (endpoint.value === 'cate') {
    state.value = { type: 'loading' };
    try {
      const res = await fetch(previewUrl.value);
      const data = await res.json();
      if (data.status !== 1) throw new Error(data.msg || '获取分类数据失败');
      if (!Array.isArray(data.data) || !data.data.length) throw new Error('该图源暂无分类数据');
      state.value = { type: 'cate', data };
    } catch (err) {
      state.value = { type: 'error', message: err.message };
    }
    return;
  }

  if (format.value === 'image') {
    state.value = { type: 'image-direct', url: previewUrl.value };
    return;
  }

  state.value = { type: 'loading' };
  try {
    const res = await fetch(previewUrl.value);
    const data = await res.json();
    if (data.status !== 1) throw new Error(data.msg || '获取数据失败');
    if (!data.data) throw new Error(data.msg || '返回数据为空');
    state.value = { type: 'image', data };
  } catch (err) {
    state.value = { type: 'error', message: err.message };
  }
}

const codeTabs = [
  {
    key: 'curl',
    label: 'cURL',
    labelText: '命令行调用',
    code: `# 随机一图（JSON）
curl "https://api.nguaduot.cn/timeline/random?json=1"

# 今日一图（图片直链，302 跳转）
curl -L "https://api.nguaduot.cn/timeline/today"

# 分类数据
curl "https://api.nguaduot.cn/timeline/cate/v2"

# 切换图源：把 timeline 改成 bing / nasa / unsplash 等
curl "https://api.nguaduot.cn/bing/random?json=1"`,
  },
  {
    key: 'fetch',
    label: 'JavaScript',
    labelText: '浏览器端 fetch',
    code: `fetch('https://api.nguaduot.cn/timeline/random?json=1')
  .then((r) => r.json())
  .then((data) => {
    if (data.status === 1) {
      console.log(data.data.imgurl);
      console.log(data.data.title);
    }
  });

fetch('https://api.nguaduot.cn/timeline/cate/v2')
  .then((r) => r.json())
  .then((data) => console.log(data.data));`,
  },
  {
    key: 'img',
    label: 'HTML img',
    labelText: '网页直接引用（注意 referrerpolicy）',
    code: `<!-- 图片直链：302 跳转加载图片 -->
<img src="https://api.nguaduot.cn/timeline/random"
     referrerpolicy="no-referrer"
     alt="随机一图">

<!-- 今日一图直链 -->
<img src="https://api.nguaduot.cn/timeline/today"
     referrerpolicy="no-referrer"
     alt="今日一图">

<!-- 先 fetch JSON 再设置 src -->
<script>
fetch('https://api.nguaduot.cn/timeline/today?json=1')
  .then((r) => r.json())
  .then((d) => {
    document.getElementById('img').src = d.data.imgurl;
  });
<\/script>
<img id="img" referrerpolicy="no-referrer">`,
  },
  {
    key: 'python',
    label: 'Python',
    labelText: 'Python requests',
    code: `import requests

r = requests.get('https://api.nguaduot.cn/timeline/random', params={'json': 1})
data = r.json()
print(data['data']['imgurl'])
print(data['data']['title'])

r = requests.get('https://api.nguaduot.cn/timeline/cate/v2')
for item in r.json()['data']:
    print(item['name'], item['count'])

# 下载图片
r = requests.get('https://api.nguaduot.cn/timeline/random')
with open('wallpaper.jpg', 'wb') as f:
    f.write(r.content)`,
  },
];
</script>

<template>
  <div class="container">
    <header class="page-header">
      <span class="header-badge">Timeline Image API</span>
      <h1>Timeline 图片 API</h1>
      <p>
        免费图片接口，支持拾光、必应、NASA、Unsplash 等 11 个图源。<br>
        <span style="color: var(--accent2);">所有接口均无需授权，可直接调用</span>
      </p>
      <a class="api-doc-link" href="https://doc.timeline.ink/#/api-image" target="_blank" rel="noopener">查看完整文档 →</a>
      <span style="margin: 0 0.5rem; opacity: 0.4;">·</span>
      <router-link class="api-doc-link" to="/admin">后台维护图库 →</router-link>
    </header>

    <div class="main-content">
      <div class="panel">
        <h2 class="panel-title">请求配置</h2>

        <div class="tab-buttons">
          <button class="tab-btn" :class="{ active: endpoint === 'random' }" @click="setEndpoint('random')">随机一图</button>
          <button class="tab-btn" :class="{ active: endpoint === 'today' }" @click="setEndpoint('today')">今日一图</button>
          <button class="tab-btn" :class="{ active: endpoint === 'cate' }" @click="setEndpoint('cate')">分类数据</button>
        </div>

        <div class="form-group">
          <label class="form-label">选择图源 (Provider)</label>
          <div class="providers-grid">
            <button
              v-for="item in providers"
              :key="item.id"
              class="provider-btn"
              :class="{ active: provider === item.id }"
              type="button"
              @click="provider = item.id"
            >
              {{ item.name }}
              <span class="provider-type">{{ item.type }}</span>
            </button>
          </div>
        </div>

        <div v-if="provider === 'custom'" class="notice" style="margin-top: 0.75rem;">
          <div class="notice-title">自定义图库</div>
          <p style="color: var(--muted); font-size: 0.82rem;">
            图片由后台维护，支持随机一图、今日一图与分类统计；切换 JSON / 图片直链均可。
          </p>
        </div>

        <div v-if="endpoint === 'cate'" class="form-group">
          <label class="form-label">分类版本 (version)</label>
          <select v-model="cateVersion" class="form-input">
            <option value="v2">v2 — 统一分类</option>
            <option value="how">how — 大类</option>
            <option value="what">what — 子类</option>
          </select>
          <small style="color: var(--muted); font-size: 0.74rem;">v2 返回大类与子类合集，how 仅大类，what 仅子类</small>
        </div>

        <div v-else class="form-group">
          <label class="form-label">返回格式</label>
          <select v-model="format" class="form-input">
            <option value="json">JSON 数据</option>
            <option value="image">图片直链</option>
          </select>
        </div>

        <div class="request-preview">{{ previewUrl }}</div>

        <div style="display: flex; gap: 0.8rem; flex-wrap: wrap;">
          <button class="btn" :disabled="state.type === 'loading'" @click="execute">
            <span v-if="state.type === 'loading'" class="loading"></span>
            {{ state.type === 'loading' ? '加载中…' : '发送请求' }}
          </button>
          <button class="btn btn-secondary" @click="copyUrl">{{ copied ? '已复制' : '复制链接' }}</button>
        </div>
      </div>

      <div class="panel">
        <h2 class="panel-title">响应结果</h2>

        <div v-if="state.type === 'idle'" class="empty-state">点击「发送请求」查看结果</div>
        <div v-else-if="state.type === 'loading'" class="empty-state"><span class="loading"></span> 加载中…</div>
        <div v-else-if="state.type === 'error'" class="notice error" style="margin: 0;">
          <div class="notice-title">请求失败</div>
          <p style="color: var(--muted); margin-top: 0.4rem;">{{ state.message }}</p>
        </div>

        <div v-else-if="state.type === 'image-direct'">
          <div style="margin-bottom: 0.7rem; color: var(--muted); font-size: 0.78rem;">图片直链（302 跳转），浏览器自动加载：</div>
          <img
            v-if="!imgError"
            class="result-image"
            :src="state.url"
            alt="图片直链"
            referrerpolicy="no-referrer"
            @error="imgError = true"
          />
          <div v-else class="notice warning" style="margin: 0 0 0.8rem;">
            图片加载失败，可能图源暂时不可用
          </div>
          <div class="result-info">
            <span class="label">直链地址</span>
            <span class="value">{{ state.url }}</span>
          </div>
        </div>

        <div v-else-if="state.type === 'image'">
          <img
            v-if="!imgError"
            class="result-image"
            :src="state.data.data.imgurl || state.data.data.thumburl"
            :alt="state.data.data.title"
            referrerpolicy="no-referrer"
            @error="imgError = true"
          />
          <div v-else class="notice warning" style="margin: 0 0 0.8rem;">图片加载失败，可能图源暂时不可用</div>
          <div class="result-info">
            <span class="label">标题</span><span class="value">{{ state.data.data.title || '-' }}</span>
            <span class="label">日期</span><span class="value">{{ state.data.data.reldate || '-' }}</span>
            <span class="label">作者</span><span class="value">{{ state.data.data.copyrightrich || state.data.data.copyright || '-' }}</span>
            <span class="label">尺寸</span><span class="value">{{ state.data.data.width || '-' }} × {{ state.data.data.height || '-' }}</span>
            <span class="label">分类</span>
            <span class="value">
              {{ state.data.data.catehowname || '-' }}<template v-if="state.data.data.catewhatname"> · {{ state.data.data.catewhatname }}</template>
            </span>
          </div>
          <details style="margin-top: 1rem;">
            <summary style="color: var(--muted); font-size: 0.8rem; cursor: pointer;">查看完整 JSON</summary>
            <pre class="result-json">{{ JSON.stringify(state.data, null, 2) }}</pre>
          </details>
        </div>

        <div v-else-if="state.type === 'cate'">
          <div style="margin-bottom: 0.7rem; color: var(--muted); font-size: 0.8rem;">共 {{ state.data.count }} 个分类</div>
          <table class="cate-table">
            <thead>
              <tr><th>ID</th><th>名称</th><th>版本</th><th>数量</th><th>浏览</th><th>评分</th></tr>
            </thead>
            <tbody>
              <tr v-for="item in state.data.data" :key="item.id">
                <td><code>{{ item.id }}</code></td>
                <td>{{ item.name || '-' }}</td>
                <td>{{ item.version || '-' }}</td>
                <td>{{ item.count }}</td>
                <td>{{ item.blink }}</td>
                <td>{{ item.score }}</td>
              </tr>
            </tbody>
          </table>
          <details style="margin-top: 1rem;">
            <summary style="color: var(--muted); font-size: 0.8rem; cursor: pointer;">查看完整 JSON</summary>
            <pre class="result-json">{{ JSON.stringify(state.data, null, 2) }}</pre>
          </details>
        </div>
      </div>
    </div>

    <CodeExamples :tabs="codeTabs" tip="提示：图片直链接口返回 302 跳转，HTML 中需添加 <code>referrerpolicy=&quot;no-referrer&quot;</code> 以避免图床防盗链拦截。" />
  </div>
</template>
