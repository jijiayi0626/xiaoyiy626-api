<script setup>
import { computed, onMounted, ref } from 'vue';
import { copyToClipboard } from '../lib/utils';

const items = ref([]);
const categories = ref([]);
const tags = ref([]);
const total = ref(0);
const page = ref(1);
const size = 24;
const loading = ref(false);
const error = ref('');
const category = ref('全部');
const keyword = ref('');
const active = ref(null);
const copied = ref(false);
let copyTimer = null;

const hasMore = computed(() => items.value.length < total.value);

async function load(reset = false) {
  if (loading.value) return;
  loading.value = true;
  error.value = '';
  try {
    const params = new URLSearchParams({ page: reset ? 1 : page.value, size });
    if (category.value && category.value !== '全部') params.set('category', category.value);
    if (keyword.value.trim()) params.set('q', keyword.value.trim());
    const res = await fetch(`/api/gallery/images?${params}`);
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(payload.message || `请求失败（${res.status}）`);
    const data = payload.data || {};
    items.value = reset ? data.items || [] : [...items.value, ...(data.items || [])];
    total.value = data.total || 0;
    categories.value = data.categories || [];
    tags.value = data.tags || [];
    page.value = (reset ? 1 : page.value) + 1;
  } catch (err) {
    error.value = err.message || '图库加载失败';
  } finally {
    loading.value = false;
  }
}

function pickCategory(name) {
  if (category.value === name) return;
  category.value = name;
  load(true);
}

function submitSearch() {
  load(true);
}

function loadMore() {
  if (hasMore.value) load(false);
}

async function copyImage(url, event) {
  event?.stopPropagation();
  const ok = await copyToClipboard(url);
  if (!ok) return;
  copied.value = true;
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => {
    copied.value = false;
  }, 1600);
}

function download(item, event) {
  event?.stopPropagation();
  const link = document.createElement('a');
  link.href = item.url;
  link.target = '_blank';
  link.rel = 'noreferrer';
  link.download = `${item.title || 'wallpaper'}.jpg`;
  link.click();
}

function closeLightbox() {
  active.value = null;
}

onMounted(() => load(true));
</script>

<template>
  <div class="container">
    <header class="page-header">
      <span class="header-badge">Wallpaper Gallery</span>
      <h1>壁纸图库</h1>
      <p>
        站点自建图库，支持分类、标签与关键词筛选。<br />
        <span style="color: var(--accent2);">图片均可直接商用，授权信息逐图可查</span>
      </p>
      <router-link class="api-doc-link" to="/wallpaper">查看壁纸 API 文档 →</router-link>
    </header>

    <section class="gallery-toolbar">
      <div class="gallery-search">
        <svg class="gallery-icon" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="11" cy="11" r="6.5" fill="none" stroke="currentColor" stroke-width="1.8" />
          <path d="m16 16 4 4" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" />
        </svg>
        <input
          v-model="keyword"
          class="form-input"
          placeholder="搜索标题、作者或标签"
          @keydown.enter="submitSearch"
        />
        <button class="btn btn-sm" @click="submitSearch">搜索</button>
      </div>
      <div class="gallery-count">
        <strong>{{ total }}</strong>
        <span>张图片</span>
      </div>
    </section>

    <div class="gallery-chips">
      <button
        class="gallery-chip"
        :class="{ active: category === '全部' }"
        type="button"
        @click="pickCategory('全部')"
      >
        全部
      </button>
      <button
        v-for="item in categories"
        :key="item.name"
        class="gallery-chip"
        :class="{ active: category === item.name }"
        type="button"
        @click="pickCategory(item.name)"
      >
        {{ item.name }}
        <span class="chip-count">{{ item.count }}</span>
      </button>
    </div>

    <div v-if="tags.length" class="gallery-tags">
      <span class="tag-label">热门标签</span>
      <span v-for="item in tags.slice(0, 12)" :key="item.name" class="tag-pill">
        {{ item.name }}
        <em>{{ item.count }}</em>
      </span>
    </div>

    <div v-if="error" class="notice error">
      <div class="notice-title">加载失败</div>
      <p style="color: var(--muted); font-size: 0.84rem;">{{ error }}</p>
    </div>

    <div v-if="loading && !items.length" class="empty-state">
      <span class="loading"></span> 正在加载图库…
    </div>

    <div v-else-if="!items.length" class="empty-state">
      图库暂时为空，管理员可以在后台批量导入图片。
    </div>

    <div v-else class="gallery-grid">
      <figure
        v-for="item in items"
        :key="item.id"
        class="gallery-card"
        @click="active = item"
      >
        <div class="gallery-thumb">
          <img :src="item.thumb || item.url" :alt="item.title || '壁纸'" loading="lazy" referrerpolicy="no-referrer" />
          <span class="gallery-cate">{{ item.category }}</span>
          <div class="gallery-hover">
            <span class="gallery-hover-title">{{ item.title || '未命名壁纸' }}</span>
            <span class="gallery-hover-meta">{{ item.author || item.from || '站点图库' }}</span>
          </div>
        </div>
        <figcaption class="gallery-meta">
          <span class="gallery-title">{{ item.title || '未命名壁纸' }}</span>
          <span class="gallery-sub">{{ item.resolution || '原始尺寸' }}<template v-if="item.license"> · {{ item.license }}</template></span>
        </figcaption>
      </figure>
    </div>

    <div v-if="items.length" class="gallery-footer">
      <button v-if="hasMore" class="btn btn-secondary" :disabled="loading" @click="loadMore">
        <span v-if="loading" class="loading"></span>
        {{ loading ? '加载中…' : '加载更多' }}
      </button>
      <span v-else class="muted">已经到底了，共 {{ total }} 张。</span>
    </div>

    <div v-if="active" class="lightbox" @click.self="closeLightbox">
      <div class="lightbox-panel">
        <button class="lightbox-close" type="button" aria-label="关闭" @click="closeLightbox">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 6l12 12M18 6 6 18" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" />
          </svg>
        </button>

        <div class="lightbox-image">
          <img :src="active.url" :alt="active.title || '壁纸'" referrerpolicy="no-referrer" />
        </div>

        <div class="lightbox-body">
          <h2 class="lightbox-title">{{ active.title || '未命名壁纸' }}</h2>
          <p class="lightbox-sub">{{ active.category }}<template v-if="active.from"> · 来自 {{ active.from }}</template></p>

          <dl class="lightbox-meta">
            <div><dt>作者</dt><dd>{{ active.author || '未标注' }}</dd></div>
            <div><dt>授权</dt><dd>{{ active.license || '站点图库' }}</dd></div>
            <div><dt>分辨率</dt><dd>{{ active.resolution || '原始尺寸' }}</dd></div>
            <div><dt>分类</dt><dd>{{ active.category }}</dd></div>
          </dl>

          <div v-if="active.tags?.length" class="lightbox-tags">
            <span v-for="tag in active.tags" :key="tag" class="tag-pill">{{ tag }}</span>
          </div>

          <div class="lightbox-actions">
            <button class="btn" @click="download(active, $event)">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <path d="M12 4v10m0 0 4-4m-4 4-4-4M5 18h14" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" />
              </svg>
              下载原图
            </button>
            <button class="btn btn-secondary" @click="copyImage(active.url, $event)">
              <svg viewBox="0 0 24 24" aria-hidden="true">
                <rect x="9" y="9" width="10" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="1.7" />
                <path d="M15 6H7a2 2 0 0 0-2 2v8" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" />
              </svg>
              {{ copied ? '已复制' : '复制链接' }}
            </button>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.gallery-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
  margin-bottom: 1rem;
}

.gallery-search {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex: 1;
  min-width: 260px;
  padding: 0.35rem 0.45rem 0.35rem 0.7rem;
  border: 1px solid var(--rule);
  border-radius: 12px;
  background: var(--bg2);
}

.gallery-search .form-input {
  border: none;
  background: transparent;
  padding-left: 0;
}

.gallery-search .form-input:focus {
  box-shadow: none;
  outline: none;
}

.gallery-icon {
  width: 17px;
  height: 17px;
  flex: none;
  color: var(--muted);
}

.gallery-count {
  display: flex;
  align-items: baseline;
  gap: 0.35rem;
  font-size: 0.8rem;
  color: var(--muted);
}

.gallery-count strong {
  font-size: 1.15rem;
  color: var(--accent);
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
}

.gallery-chips {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  margin-bottom: 0.9rem;
}

.gallery-chip {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.3rem 0.72rem;
  border-radius: 999px;
  border: 1px solid var(--rule);
  background: color-mix(in srgb, var(--bg2) 80%, transparent);
  color: var(--muted);
  font-size: 0.78rem;
  font-family: inherit;
  cursor: pointer;
  transition: all 0.18s ease;
}

.gallery-chip:hover {
  color: var(--ink);
  border-color: color-mix(in srgb, var(--accent) 40%, var(--rule));
}

.gallery-chip.active {
  color: #fff;
  border-color: transparent;
  background: linear-gradient(135deg, var(--accent), var(--accent3));
  box-shadow: 0 6px 16px color-mix(in srgb, var(--accent) 26%, transparent);
}

.chip-count {
  font-size: 0.68rem;
  opacity: 0.75;
}

.gallery-tags {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.4rem;
  margin-bottom: 1.2rem;
}

.tag-label {
  font-size: 0.72rem;
  color: var(--muted);
  margin-right: 0.2rem;
}

.tag-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  padding: 0.16rem 0.5rem;
  border: 1px solid var(--rule);
  border-radius: 999px;
  font-size: 0.7rem;
  color: var(--muted);
}

.tag-pill em {
  font-style: normal;
  opacity: 0.6;
}

.gallery-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(230px, 1fr));
  gap: 1rem;
}

.gallery-card {
  margin: 0;
  border: 1px solid var(--rule);
  border-radius: 14px;
  overflow: hidden;
  background: var(--bg2);
  cursor: zoom-in;
  transition: transform 0.22s ease, border-color 0.22s ease, box-shadow 0.22s ease;
}

.gallery-card:hover {
  transform: translateY(-3px);
  border-color: color-mix(in srgb, var(--accent) 45%, var(--rule));
  box-shadow: 0 16px 32px color-mix(in srgb, #000 18%, transparent);
}

.gallery-thumb {
  position: relative;
  aspect-ratio: 16 / 10;
  overflow: hidden;
  background: var(--bg3);
}

.gallery-thumb img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  display: block;
  transition: transform 0.4s ease;
}

.gallery-card:hover .gallery-thumb img {
  transform: scale(1.06);
}

.gallery-cate {
  position: absolute;
  top: 0.55rem;
  left: 0.55rem;
  padding: 0.16rem 0.5rem;
  border-radius: 999px;
  font-size: 0.66rem;
  color: #fff;
  background: color-mix(in srgb, #0b1220 62%, transparent);
  backdrop-filter: blur(6px);
}

.gallery-hover {
  position: absolute;
  inset: auto 0 0 0;
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  padding: 1.6rem 0.7rem 0.6rem;
  background: linear-gradient(to top, color-mix(in srgb, #05080f 82%, transparent), transparent);
  opacity: 0;
  transition: opacity 0.22s ease;
}

.gallery-card:hover .gallery-hover {
  opacity: 1;
}

.gallery-hover-title {
  font-size: 0.8rem;
  font-weight: 600;
  color: #fff;
}

.gallery-hover-meta {
  font-size: 0.68rem;
  color: color-mix(in srgb, #fff 72%, transparent);
}

.gallery-meta {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  padding: 0.6rem 0.75rem 0.7rem;
}

.gallery-title {
  font-size: 0.8rem;
  font-weight: 600;
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gallery-sub {
  font-size: 0.68rem;
  color: var(--muted);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.gallery-footer {
  display: flex;
  justify-content: center;
  margin-top: 1.6rem;
  font-size: 0.8rem;
}

.lightbox {
  position: fixed;
  inset: 0;
  z-index: 120;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.5rem;
  background: color-mix(in srgb, #05080f 72%, transparent);
  backdrop-filter: blur(8px);
}

.lightbox-panel {
  position: relative;
  display: grid;
  grid-template-columns: minmax(0, 1.5fr) minmax(0, 1fr);
  width: min(1080px, 100%);
  max-height: 88vh;
  overflow: hidden;
  border-radius: 18px;
  border: 1px solid color-mix(in srgb, var(--rule) 80%, transparent);
  background: var(--bg2);
}

@media (max-width: 880px) {
  .lightbox-panel {
    grid-template-columns: 1fr;
    overflow-y: auto;
  }
}

.lightbox-close {
  position: absolute;
  top: 0.7rem;
  right: 0.7rem;
  z-index: 2;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  width: 32px;
  height: 32px;
  border-radius: 50%;
  border: 1px solid color-mix(in srgb, #fff 26%, transparent);
  background: color-mix(in srgb, #05080f 55%, transparent);
  color: #fff;
  cursor: pointer;
}

.lightbox-close svg {
  width: 16px;
  height: 16px;
}

.lightbox-image {
  display: flex;
  align-items: center;
  justify-content: center;
  background: #05080f;
  min-height: 260px;
}

.lightbox-image img {
  width: 100%;
  height: 100%;
  max-height: 88vh;
  object-fit: contain;
}

.lightbox-body {
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
  padding: 1.4rem;
  overflow-y: auto;
}

.lightbox-title {
  margin: 0;
  font-size: 1.05rem;
}

.lightbox-sub {
  margin: 0;
  font-size: 0.78rem;
  color: var(--muted);
}

.lightbox-meta {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.55rem;
  margin: 0;
}

.lightbox-meta > div {
  padding: 0.5rem 0.6rem;
  border-radius: 9px;
  background: var(--bg);
  border: 1px solid var(--rule);
}

.lightbox-meta dt {
  font-size: 0.66rem;
  color: var(--muted);
  margin-bottom: 0.15rem;
}

.lightbox-meta dd {
  margin: 0;
  font-size: 0.78rem;
  word-break: break-all;
}

.lightbox-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
}

.lightbox-actions {
  display: flex;
  gap: 0.6rem;
  flex-wrap: wrap;
  margin-top: auto;
}

.lightbox-actions svg {
  width: 15px;
  height: 15px;
}
</style>
