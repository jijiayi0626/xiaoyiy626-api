<script setup>
import { computed, onMounted, ref } from 'vue';
import CodeExamples from '../components/CodeExamples.vue';
import { copyToClipboard } from '../lib/utils';

const KEY_STORAGE = 'wallpaper_key';
const key = ref(localStorage.getItem(KEY_STORAGE) || '');
const action = ref('random');
const category = ref('');
const tag = ref('');
const orientation = ref('');
const categories = ref([]);
const state = ref({ type: 'idle' });
const copied = ref(false);
const previewSrc = ref('/api/images/random');
const previewError = ref(false);

const endpoints = [
  { method: 'GET', path: '/api/v1/ping', desc: '验证 API Key，返回套餐与本次额度' },
  { method: 'GET', path: '/api/v1/wallpaper/random', desc: '随机一张壁纸，支持分类、标签、横竖屏筛选' },
  { method: 'GET', path: '/api/v1/wallpaper/today', desc: '每日固定一张，同一自然日结果一致' },
  { method: 'GET', path: '/api/v1/wallpaper/categories', desc: '返回分类与每类数量，用于构建筛选器' },
  { method: 'GET', path: '/api/v1/wallpaper/pair', desc: '桌面 + 锁屏双图配对，避免重复' },
];

const features = [
  {
    paths: ['M20.5 12a8.5 8.5 0 1 1-2.5-6', 'M20.5 4.5V10H15'],
    title: '每日轮换',
    desc: '今日一图按北京时间自然日固定，适合作为网站每日背景或锁屏推荐。',
  },
  {
    paths: ['M4 5.5h16v13H4z', 'M4 15l4.5-4.5 3.5 3.5 3-3L20 15.5', 'M9 8.6a1.2 1.2 0 1 0 0 .01'],
    title: '4K 原图直链',
    desc: '返回原图与缩略图地址，图片由自有图库或授权图源托管，可直接用于网页与 App。',
  },
  {
    paths: [
      'M20.6 13.4 13.4 20.6a2 2 0 0 1-2.8 0l-7.2-7.2a2 2 0 0 1-.6-1.4V4.8a2 2 0 0 1 2-2H12a2 2 0 0 1 1.4.6l7.2 7.2a2 2 0 0 1 0 2.8Z',
      'M7.6 8.4a1.1 1.1 0 1 0 0 .01',
    ],
    title: '分类与标签',
    desc: '按自然、城市、极简、动漫等分类筛选，也支持标签组合，返回结构稳定。',
  },
  {
    paths: ['M12 3 3 7.5l9 4.5 9-4.5L12 3Z', 'M3 12l9 4.5 9-4.5', 'M3 16.5 12 21l9-4.5'],
    title: '桌面 / 锁屏配对',
    desc: '一次请求返回两张不重复的壁纸，适合做手机壁纸轮换与桌面小组件。',
  },
  {
    paths: ['M12 3 5 6v5c0 4.6 3 7.6 7 9 4-1.4 7-4.4 7-9V6l-7-3Z', 'm9 11.8 2.1 2.1L15.5 9.6'],
    title: '授权信息可查',
    desc: '每张图可附带作者、来源与授权说明，商业使用前可逐图确认。',
  },
  {
    paths: ['M4.5 18a8 8 0 1 1 15 0', 'M12 13.5 16 9.5', 'M4.5 18h15'],
    title: '限流与用量',
    desc: '每个 Key 独立计量，响应头返回套餐、剩余额度与限流信息，便于客户端退避。',
  },
];

const requestUrl = computed(() => {
  const params = new URLSearchParams();
  if (category.value) params.set('category', category.value);
  if (tag.value) params.set('tag', tag.value);
  if (orientation.value) params.set('orientation', orientation.value);
  const query = params.toString();
  return `/api/v1/wallpaper/${action.value}${query ? `?${query}` : ''}`;
});

function saveKey() {
  localStorage.setItem(KEY_STORAGE, key.value.trim());
}

async function execute() {
  if (!key.value.trim()) {
    state.value = { type: 'error', message: '请先在控制台创建 API Key，并填写到左侧输入框。' };
    return;
  }
  saveKey();
  state.value = { type: 'loading' };
  try {
    const res = await fetch(requestUrl.value, {
      headers: { 'X-Api-Key': key.value.trim(), Accept: 'application/json' },
    });
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(payload.message || `请求失败（${res.status}）`);
    state.value = { type: 'result', action: action.value, data: payload.data };
  } catch (err) {
    state.value = { type: 'error', message: err.message || '请求失败' };
  }
}

async function loadCategories() {
  if (!key.value.trim()) return;
  try {
    const res = await fetch('/api/v1/wallpaper/categories', {
      headers: { 'X-Api-Key': key.value.trim() },
    });
    const payload = await res.json().catch(() => ({}));
    if (res.ok && Array.isArray(payload.data?.categories)) {
      categories.value = payload.data.categories;
    }
  } catch {
    /* 忽略 */
  }
}

async function copyUrl() {
  const absolute = `${window.location.origin}${requestUrl.value}`;
  const ok = await copyToClipboard(absolute);
  if (!ok) return;
  copied.value = true;
  setTimeout(() => {
    copied.value = false;
  }, 1500);
}

function refreshPreview() {
  previewError.value = false;
  previewSrc.value = `/api/images/random?t=${Date.now()}`;
}

onMounted(() => {
  if (key.value) loadCategories();
});

const codeTabs = [
  {
    key: 'curl',
    label: 'cURL',
    labelText: '命令行调用',
    code: `# 验证 Key
curl -H "Authorization: Bearer xy_你的Key" \\
  "https://api.inumc.dpdns.org/api/v1/ping"

# 随机一张（默认 JSON）
curl -H "Authorization: Bearer xy_你的Key" \\
  "https://api.inumc.dpdns.org/api/v1/wallpaper/random"

# 指定分类 + 横屏
curl -H "Authorization: Bearer xy_你的Key" \\
  "https://api.inumc.dpdns.org/api/v1/wallpaper/random?category=自然&orientation=landscape"

# 302 直接跳转到图片
curl -L "https://api.inumc.dpdns.org/api/v1/wallpaper/today?format=redirect&key=xy_你的Key"`,
  },
  {
    key: 'fetch',
    label: 'JavaScript',
    labelText: '浏览器端 fetch',
    code: `const res = await fetch(
  'https://api.inumc.dpdns.org/api/v1/wallpaper/random?category=城市',
  { headers: { 'X-Api-Key': 'xy_你的Key' } }
);
const { data } = await res.json();
document.body.style.backgroundImage = \`url(\${data.url})\`;
console.log(data.title, data.author, data.license);`,
  },
  {
    key: 'img',
    label: 'HTML img',
    labelText: '网页直接引用',
    code: `<!-- JSON 接口先取地址，再设置 img.src -->
<script>
fetch('https://api.inumc.dpdns.org/api/v1/wallpaper/today', {
  headers: { 'X-Api-Key': 'xy_你的Key' },
})
  .then((r) => r.json())
  .then(({ data }) => {
    document.getElementById('wallpaper').src = data.url;
  });
<\/script>

<img id="wallpaper" referrerpolicy="no-referrer" alt="今日壁纸">`,
  },
  {
    key: 'python',
    label: 'Python',
    labelText: 'Python requests',
    code: `import requests

API = 'https://api.inumc.dpdns.org/api/v1/wallpaper'
headers = {'X-Api-Key': 'xy_你的Key'}

data = requests.get(f'{API}/today', headers=headers, timeout=10).json()['data']
print(data['title'], data['resolution'])
print(data['url'])

img = requests.get(data['url'], timeout=30)
with open('wallpaper.jpg', 'wb') as f:
    f.write(img.content)`,
  },
];
</script>

<template>
  <div class="container">
    <section class="wallpaper-hero">
      <span class="header-badge">Wallpaper Rotation API</span>
      <h1>壁纸轮换 API</h1>
      <p class="wallpaper-sub">
        为网站、App 与桌面端提供稳定的每日壁纸、随机壁纸与桌面 / 锁屏配对接口。
        分类筛选、4K 原图、授权信息与用量统计一次到位。
      </p>
      <div class="wallpaper-cta">
        <router-link class="btn" to="/console">免费创建 API Key</router-link>
        <router-link class="btn btn-secondary" to="/gallery">浏览壁纸图库</router-link>
        <router-link class="btn btn-secondary" to="/pricing">查看套餐</router-link>
      </div>
      <div class="wallpaper-stats">
        <div class="wallpaper-stat"><span class="stat-value">5</span><span class="stat-label">核心接口</span></div>
        <div class="wallpaper-stat"><span class="stat-value">4K</span><span class="stat-label">原图直链</span></div>
        <div class="wallpaper-stat"><span class="stat-value">每日</span><span class="stat-label">自动轮换</span></div>
        <div class="wallpaper-stat"><span class="stat-value">商用</span><span class="stat-label">授权可查</span></div>
      </div>
    </section>

    <div class="wallpaper-preview">
      <img
        v-if="!previewError"
        :src="previewSrc"
        alt="壁纸预览"
        referrerpolicy="no-referrer"
        @error="previewError = true"
      />
      <div v-else class="preview-fallback">
        <span>图库预览</span>
        <small>管理员添加壁纸后，这里会展示随机预览</small>
      </div>
      <div class="preview-overlay">
        <div>
          <div class="preview-title">今日壁纸 · 实时预览</div>
          <div class="preview-desc">预览来自站点自建图库，正式接口返回完整元数据</div>
        </div>
        <button class="btn btn-secondary btn-sm" @click="refreshPreview">换一张</button>
      </div>
    </div>

    <div class="wallpaper-demo">
      <section class="panel">
        <h2 class="panel-title">在线调试</h2>

        <div class="form-group">
          <label class="form-label">API Key</label>
          <input
            v-model="key"
            class="form-input"
            placeholder="xy_..."
            @change="saveKey"
          />
          <small class="demo-hint">
            还没有 Key？前往 <router-link to="/console">控制台</router-link> 免费创建，Key 只保存在你的浏览器。
          </small>
        </div>

        <div class="form-group">
          <label class="form-label">接口</label>
          <div class="tab-buttons" style="margin-bottom: 0;">
            <button
              v-for="item in [
                { id: 'random', label: '随机' },
                { id: 'today', label: '今日' },
                { id: 'pair', label: '配对' },
                { id: 'categories', label: '分类' },
              ]"
              :key="item.id"
              class="tab-btn"
              :class="{ active: action === item.id }"
              @click="action = item.id"
            >
              {{ item.label }}
            </button>
          </div>
        </div>

        <template v-if="action !== 'categories'">
          <div class="form-row">
            <div class="form-group">
              <label class="form-label">分类</label>
              <input v-model="category" class="form-input" list="wallpaper-categories" placeholder="留空为全部" />
              <datalist id="wallpaper-categories">
                <option v-for="item in categories" :key="item.name" :value="item.name">
                  {{ item.count }} 张
                </option>
              </datalist>
            </div>
            <div class="form-group">
              <label class="form-label">标签</label>
              <input v-model="tag" class="form-input" placeholder="如：极简" />
            </div>
          </div>

          <div class="form-group">
            <label class="form-label">方向</label>
            <select v-model="orientation" class="form-input">
              <option value="">不限</option>
              <option value="landscape">横屏 / 桌面</option>
              <option value="portrait">竖屏 / 手机</option>
              <option value="square">方形</option>
            </select>
          </div>
        </template>

        <div class="form-group">
          <label class="form-label">请求地址</label>
          <div class="request-preview">{{ requestUrl }}</div>
        </div>

        <div style="display: flex; gap: 0.6rem; flex-wrap: wrap;">
          <button class="btn" :disabled="state.type === 'loading'" @click="execute">
            <span v-if="state.type === 'loading'" class="loading"></span>
            {{ state.type === 'loading' ? '请求中…' : '发送请求' }}
          </button>
          <button class="btn btn-secondary" @click="copyUrl">{{ copied ? '已复制' : '复制链接' }}</button>
          <button class="btn btn-secondary" @click="loadCategories">刷新分类</button>
        </div>
      </section>

      <section class="panel demo-result">
        <h2 class="panel-title">响应结果</h2>

        <div v-if="state.type === 'idle'" class="empty-state">
          填写 API Key 后点击「发送请求」查看实时结果
        </div>
        <div v-else-if="state.type === 'loading'" class="empty-state">
          <span class="loading"></span> 正在请求…
        </div>
        <div v-else-if="state.type === 'error'" class="notice error" style="margin: 0;">
          <div class="notice-title">请求失败</div>
          <p style="color: var(--muted); margin-top: 0.4rem;">{{ state.message }}</p>
        </div>

        <template v-else-if="state.type === 'result'">
          <template v-if="state.action === 'categories'">
            <div class="demo-meta">共 {{ state.data.total }} 张壁纸，{{ state.data.categories.length }} 个分类</div>
            <table class="cate-table">
              <thead><tr><th>分类</th><th>数量</th></tr></thead>
              <tbody>
                <tr v-for="item in state.data.categories" :key="item.name">
                  <td>{{ item.name }}</td>
                  <td>{{ item.count }}</td>
                </tr>
              </tbody>
            </table>
          </template>

          <template v-else-if="state.action === 'pair'">
            <div class="pair-grid">
              <figure v-for="(item, label) in { home: state.data.home, lock: state.data.lock }" :key="label" class="pair-item">
                <img :src="item.url" :alt="item.title" referrerpolicy="no-referrer" />
                <figcaption>
                  <strong>{{ label === 'home' ? '桌面' : '锁屏' }}</strong>
                  {{ item.title }} · {{ item.resolution || '原始尺寸' }}
                </figcaption>
              </figure>
            </div>
          </template>

          <template v-else>
            <img class="demo-image" :src="state.data.url" :alt="state.data.title" referrerpolicy="no-referrer" />
            <div class="demo-meta">
              <span>{{ state.data.title }}</span>
              <span>{{ state.data.category }} · {{ state.data.resolution || '原始尺寸' }}</span>
              <span>{{ state.data.author || '佚名' }}</span>
              <span v-if="state.data.license">{{ state.data.license }}</span>
            </div>
          </template>

          <details style="margin-top: 1rem;">
            <summary style="color: var(--muted); font-size: 0.8rem; cursor: pointer;">查看完整 JSON</summary>
            <pre class="result-json">{{ JSON.stringify(state.data, null, 2) }}</pre>
          </details>
        </template>
      </section>
    </div>

    <div class="panel" style="margin-top: 1.5rem;">
      <h2 class="panel-title">接口列表</h2>
      <table class="endpoint-table">
        <thead><tr><th>接口</th><th>说明</th></tr></thead>
        <tbody>
          <tr v-for="item in endpoints" :key="item.path">
            <td><span class="method">{{ item.method }}</span>{{ item.path }}</td>
            <td>{{ item.desc }}</td>
          </tr>
        </tbody>
      </table>
      <p class="demo-hint" style="margin-top: 0.5rem;">
        所有 v1 接口都需要 API Key，可通过 <code>Authorization: Bearer &lt;key&gt;</code>、
        <code>X-Api-Key</code> 或 <code>?key=</code> 传入。响应头包含 <code>X-RateLimit-*</code> 限流信息。
      </p>
    </div>

    <div class="feature-grid">
      <div v-for="item in features" :key="item.title" class="feature-card">
        <div class="feature-icon">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path
              v-for="path in item.paths"
              :key="path"
              :d="path"
              fill="none"
              stroke="currentColor"
              stroke-width="1.6"
              stroke-linecap="round"
              stroke-linejoin="round"
            />
          </svg>
        </div>
        <h3>{{ item.title }}</h3>
        <p>{{ item.desc }}</p>
      </div>
    </div>

    <CodeExamples :tabs="codeTabs" tip="提示：图片直链接口返回 302 跳转，HTML 中请添加 <code>referrerpolicy=&quot;no-referrer&quot;</code>。每日额度按北京时间自然日重置。" />

    <section class="wallpaper-cta-banner">
      <div>
        <h2>准备把壁纸接进你的产品？</h2>
        <p>免费套餐足够调试与个人项目，基础版 / 专业版适合正式上线。</p>
      </div>
      <div class="wallpaper-cta">
        <router-link class="btn" to="/console">创建 API Key</router-link>
        <router-link class="btn btn-secondary" to="/pricing">对比套餐</router-link>
      </div>
    </section>
  </div>
</template>

<style scoped>
.wallpaper-hero {
  position: relative;
  text-align: center;
  padding: 2.5rem 1rem 2rem;
  overflow: hidden;
}

.wallpaper-hero::before {
  content: '';
  position: absolute;
  top: -240px;
  left: 50%;
  width: 600px;
  height: 600px;
  transform: translateX(-50%);
  border-radius: 50%;
  background:
    radial-gradient(circle at 42% 40%, color-mix(in srgb, var(--accent3) 24%, transparent), transparent 58%),
    radial-gradient(circle at 62% 62%, color-mix(in srgb, var(--accent) 20%, transparent), transparent 60%);
  filter: blur(20px);
  opacity: 0.85;
  pointer-events: none;
}

.wallpaper-hero > * {
  position: relative;
  z-index: 1;
}

.wallpaper-hero h1 {
  font-size: clamp(2rem, 5vw, 3rem);
  font-weight: 800;
  letter-spacing: -0.02em;
  background: linear-gradient(135deg, var(--accent), var(--accent2));
  -webkit-background-clip: text;
  -webkit-text-fill-color: transparent;
  background-clip: text;
  margin: 0.8rem 0;
}

.wallpaper-sub {
  color: var(--muted);
  max-width: 680px;
  margin: 0 auto;
  font-size: 0.98rem;
  line-height: 1.8;
}

.wallpaper-cta {
  display: flex;
  gap: 0.7rem;
  justify-content: center;
  flex-wrap: wrap;
  margin-top: 1.4rem;
}

.wallpaper-cta a {
  text-decoration: none;
}

.wallpaper-stats {
  display: flex;
  justify-content: center;
  gap: 2.5rem;
  flex-wrap: wrap;
  margin-top: 1.8rem;
}

.wallpaper-stat {
  display: flex;
  flex-direction: column;
  align-items: center;
}

.wallpaper-stat .stat-value {
  font-size: 1.4rem;
  font-weight: 800;
  color: var(--accent);
  font-family: 'SF Mono', Monaco, Consolas, monospace;
}

.wallpaper-stat .stat-label {
  font-size: 0.7rem;
  color: var(--muted);
  letter-spacing: 0.06em;
  text-transform: uppercase;
}

.wallpaper-preview {
  position: relative;
  border-radius: 18px;
  overflow: hidden;
  border: 1px solid var(--rule);
  height: 340px;
  background: var(--bg2);
  margin-bottom: 1.5rem;
  box-shadow: var(--shadow-md);
}

.wallpaper-preview img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
}

.preview-fallback {
  width: 100%;
  height: 100%;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  background:
    radial-gradient(circle at 20% 20%, color-mix(in srgb, var(--accent) 22%, transparent), transparent 50%),
    radial-gradient(circle at 80% 80%, color-mix(in srgb, var(--accent2) 18%, transparent), transparent 50%),
    var(--bg2);
  color: var(--muted);
}

.preview-fallback span {
  font-size: 1.1rem;
  font-weight: 700;
  color: var(--ink);
}

.preview-fallback small {
  font-size: 0.78rem;
}

.preview-overlay {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  padding: 2.4rem 1.4rem 1.2rem;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 1rem;
  background: linear-gradient(to top, rgba(15, 23, 42, 0.85), transparent);
  color: #fff;
}

.preview-title {
  font-weight: 700;
  font-size: 0.95rem;
}

.preview-desc {
  font-size: 0.75rem;
  opacity: 0.78;
}

.wallpaper-demo {
  display: grid;
  grid-template-columns: 400px minmax(0, 1fr);
  gap: 1.5rem;
  align-items: start;
}

@media (max-width: 960px) {
  .wallpaper-demo {
    grid-template-columns: 1fr;
  }
}

.demo-hint {
  display: block;
  color: var(--muted);
  font-size: 0.74rem;
  line-height: 1.7;
  margin-top: 0.4rem;
}

.demo-result {
  min-height: 420px;
}

.demo-image {
  width: 100%;
  max-height: 340px;
  object-fit: cover;
  border-radius: 10px;
  border: 1px solid var(--rule);
  display: block;
}

.demo-meta {
  display: flex;
  gap: 0.8rem;
  flex-wrap: wrap;
  color: var(--muted);
  font-size: 0.78rem;
  margin-top: 0.7rem;
}

.demo-meta span:first-child {
  color: var(--ink);
  font-weight: 600;
}

.pair-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 0.8rem;
}

.pair-item {
  border: 1px solid var(--rule);
  border-radius: 10px;
  overflow: hidden;
  background: var(--bg);
}

.pair-item img {
  width: 100%;
  height: 200px;
  object-fit: cover;
  display: block;
}

.pair-item figcaption {
  padding: 0.5rem 0.65rem;
  font-size: 0.74rem;
  color: var(--muted);
}

.pair-item strong {
  color: var(--accent);
  margin-right: 0.35rem;
}

.feature-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 1.25rem;
  margin-top: 1.5rem;
}

@media (max-width: 900px) {
  .feature-grid {
    grid-template-columns: repeat(2, 1fr);
  }
}

@media (max-width: 620px) {
  .feature-grid {
    grid-template-columns: 1fr;
  }
}

.feature-card {
  background: var(--bg2);
  border: 1px solid var(--rule);
  border-radius: 14px;
  padding: 1.25rem;
}

.feature-icon {
  width: 34px;
  height: 34px;
  border-radius: 9px;
  display: grid;
  place-items: center;
  background: color-mix(in srgb, var(--accent) 12%, transparent);
  color: var(--accent);
  font-size: 1rem;
  margin-bottom: 0.7rem;
}

.feature-icon svg {
  width: 18px;
  height: 18px;
}

.feature-card h3 {
  font-size: 0.95rem;
  margin-bottom: 0.4rem;
  color: var(--ink);
}

.feature-card p {
  color: var(--muted);
  font-size: 0.82rem;
  line-height: 1.75;
}

.wallpaper-cta-banner {
  margin-top: 2rem;
  border-radius: 16px;
  border: 1px solid var(--rule);
  background:
    radial-gradient(circle at 90% 10%, color-mix(in srgb, var(--accent) 18%, transparent), transparent 55%),
    var(--bg2);
  padding: 2rem;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1.5rem;
  flex-wrap: wrap;
}

.wallpaper-cta-banner h2 {
  font-size: 1.3rem;
  margin-bottom: 0.4rem;
}

.wallpaper-cta-banner p {
  color: var(--muted);
  font-size: 0.85rem;
}

.wallpaper-cta-banner .wallpaper-cta {
  margin-top: 0;
}
</style>
