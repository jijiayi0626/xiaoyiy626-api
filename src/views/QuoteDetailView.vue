<script setup>
import { computed, onMounted, ref, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import { copyToClipboard } from '../lib/utils';

const route = useRoute();
const router = useRouter();

const quote = ref(null);
const loading = ref(true);
const error = ref('');
const copied = ref(false);
const linkCopied = ref(false);

const originText = computed(() => {
  if (!quote.value) return '';
  const parts = [];
  if (quote.value.from_who) parts.push(quote.value.from_who);
  if (quote.value.from) parts.push(`《${quote.value.from}》`);
  return parts.join(' ');
});

const publishedAt = computed(() => {
  if (!quote.value?.created_at) return '';
  const date = new Date(quote.value.created_at);
  if (Number.isNaN(date.getTime())) return '';
  return date.toLocaleDateString('zh-CN');
});

async function load() {
  loading.value = true;
  error.value = '';
  quote.value = null;
  try {
    const res = await fetch(`/api/quote/${encodeURIComponent(route.params.id)}`);
    const payload = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(payload.message || '句子不存在');
    quote.value = payload.data;
    document.title = `${payload.data.text.slice(0, 24)} — 句子详情`;
  } catch (err) {
    error.value = err.message || '加载失败';
  } finally {
    loading.value = false;
  }
}

async function copyText(text, flag) {
  const ok = await copyToClipboard(text);
  if (!ok) return;
  flag.value = true;
  setTimeout(() => {
    flag.value = false;
  }, 1500);
}

function copyQuote() {
  if (quote.value) copyText(quote.value.text, copied);
}

function copyLink() {
  copyText(window.location.href, linkCopied);
}

async function nextQuote() {
  try {
    const exclude = quote.value?.id || '';
    const res = await fetch(`/api/quote/random?exclude=${encodeURIComponent(exclude)}`);
    const payload = await res.json().catch(() => ({}));
    if (res.ok && payload.data?.id) {
      router.push(`/quote/${payload.data.id}`);
    }
  } catch {
    /* 忽略 */
  }
}

onMounted(load);
watch(() => route.params.id, load);
</script>

<template>
  <div class="container">
    <header class="page-header">
      <span class="header-badge">Quote Detail</span>
      <h1>句子详情</h1>
      <p>每一句收录都保留出处、作者、朝代、赏析与创作背景</p>
    </header>

    <div v-if="loading" class="panel empty-state">
      <span class="loading"></span> 正在加载句子…
    </div>

    <div v-else-if="error" class="panel">
      <div class="notice error" style="margin: 0;">
        <div class="notice-title">无法打开这个句子</div>
        <p style="color: var(--muted); margin-top: 0.4rem;">{{ error }}</p>
      </div>
      <div style="display: flex; gap: 0.6rem; margin-top: 1rem; flex-wrap: wrap;">
        <button class="btn" @click="nextQuote">随机看一句</button>
        <router-link class="btn btn-secondary" to="/hitokoto">返回一言 API</router-link>
      </div>
    </div>

    <template v-else-if="quote">
      <div class="quote-detail-layout">
        <div class="quote-main">
          <section class="panel quote-hero">
            <div class="quote-flags">
              <span class="mode-badge">{{ quote.typeName || '精选' }}</span>
              <span v-if="quote.dynasty" class="quote-dynasty">{{ quote.dynasty }}</span>
              <span class="quote-id">#{{ quote.seq }} · {{ quote.id }}</span>
            </div>

            <p class="detail-text">{{ quote.text }}</p>

            <div class="detail-origin">
              <span v-if="originText">{{ originText }}</span>
              <span v-else class="muted">佚名</span>
            </div>

            <div v-if="quote.tags?.length" class="detail-tags">
              <span v-for="tag in quote.tags" :key="tag" class="detail-tag">#{{ tag }}</span>
            </div>

            <div class="detail-actions">
              <button class="btn btn-sm" @click="copyQuote">
                {{ copied ? '已复制' : '复制句子' }}
              </button>
              <button class="btn btn-sm btn-secondary" @click="copyLink">
                {{ linkCopied ? '链接已复制' : '复制链接' }}
              </button>
              <button class="btn btn-sm btn-secondary" @click="nextQuote">换一句</button>
            </div>
          </section>

          <section v-if="quote.appreciation" class="panel detail-section">
            <h2>赏析</h2>
            <p>{{ quote.appreciation }}</p>
          </section>

          <section v-if="quote.background" class="panel detail-section">
            <h2>出处与创作背景</h2>
            <p>{{ quote.background }}</p>
          </section>

          <section v-if="!quote.appreciation && !quote.background" class="panel detail-section">
            <h2>关于这句</h2>
            <p class="muted">
              这句收录暂时还没有补充赏析与背景。你可以在后台的一言库中继续完善它的出处、朝代、赏析与历史背景。
            </p>
          </section>
        </div>

        <aside class="quote-side">
          <section class="panel">
            <h2 class="panel-title">出处档案</h2>
            <div class="archive-list">
              <div class="archive-item">
                <span class="archive-label">句子 ID</span>
                <span class="archive-value" style="font-family: ui-monospace, SFMono-Regular, Menlo, monospace;">
                  {{ quote.id }}<template v-if="quote.seq"> · #{{ quote.seq }}</template>
                </span>
              </div>
              <div class="archive-item">
                <span class="archive-label">作者</span>
                <span class="archive-value">{{ quote.from_who || '佚名' }}</span>
              </div>
              <div class="archive-item">
                <span class="archive-label">出处</span>
                <span class="archive-value">{{ quote.from || '未标注' }}</span>
              </div>
              <div class="archive-item">
                <span class="archive-label">朝代 / 年代</span>
                <span class="archive-value">{{ quote.dynasty || '未标注' }}</span>
              </div>
              <div class="archive-item">
                <span class="archive-label">分类</span>
                <span class="archive-value">{{ quote.typeName || '其他' }}</span>
              </div>
              <div v-if="publishedAt" class="archive-item">
                <span class="archive-label">收录时间</span>
                <span class="archive-value">{{ publishedAt }}</span>
              </div>
            </div>
          </section>

          <section v-if="quote.related?.length" class="panel" style="margin-top: 1.25rem;">
            <h2 class="panel-title">相关句子</h2>
            <div class="related-list">
              <router-link
                v-for="item in quote.related"
                :key="item.id"
                :to="`/quote/${item.id}`"
                class="related-item"
              >
                <span class="related-text">{{ item.text }}</span>
                <span class="related-from">{{ item.from_who || '佚名' }}{{ item.from ? `《${item.from}》` : '' }}</span>
              </router-link>
            </div>
          </section>

          <section class="panel quote-api-note" style="margin-top: 1.25rem;">
            <h2 class="panel-title">用 API 获取</h2>
            <p class="quote-api-desc">随机句子接口会返回同样的详情入口。</p>
            <div class="request-preview">GET /api/quote/random</div>
            <router-link class="btn btn-secondary btn-sm" to="/hitokoto" style="margin-top: 0.8rem;">
              查看一言 API →
            </router-link>
          </section>
        </aside>
      </div>
    </template>
  </div>
</template>

<style scoped>
.quote-detail-layout {
  display: grid;
  grid-template-columns: minmax(0, 1fr) 320px;
  gap: 1.6rem;
  align-items: start;
}

@media (max-width: 960px) {
  .quote-detail-layout {
    grid-template-columns: 1fr;
  }
}

.quote-side {
  position: sticky;
  top: 88px;
}

@media (max-width: 960px) {
  .quote-side {
    position: static;
  }
}

.quote-hero {
  position: relative;
  padding: 2.8rem 2.2rem;
  overflow: hidden;
  border-color: color-mix(in srgb, var(--accent) 26%, var(--rule));
  box-shadow: var(--shadow-md);
  background:
    radial-gradient(circle at 90% 6%, color-mix(in srgb, var(--accent) 20%, transparent), transparent 48%),
    radial-gradient(circle at 4% 96%, color-mix(in srgb, var(--accent3) 16%, transparent), transparent 48%),
    color-mix(in srgb, var(--bg2) 96%, transparent);
}

.quote-hero::before {
  content: '“';
  position: absolute;
  top: -0.3rem;
  left: 1.2rem;
  font-size: 8rem;
  line-height: 1;
  color: color-mix(in srgb, var(--accent) 18%, transparent);
  font-family: Georgia, 'Times New Roman', serif;
  pointer-events: none;
}

.quote-flags {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  margin-bottom: 1.2rem;
  position: relative;
  z-index: 1;
}

.quote-id {
  font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
  font-size: 0.68rem;
  color: var(--muted);
  border: 1px solid var(--rule);
  border-radius: 999px;
  padding: 0.16rem 0.55rem;
  background: color-mix(in srgb, var(--bg) 55%, transparent);
}

.quote-dynasty {
  font-size: 0.7rem;
  color: var(--muted);
  border: 1px solid var(--rule);
  border-radius: 999px;
  padding: 0.12rem 0.55rem;
}

.detail-text {
  position: relative;
  z-index: 1;
  font-family: 'Noto Serif SC', 'Songti SC', 'STSong', 'SimSun', Georgia, serif;
  font-size: clamp(1.55rem, 3vw, 2.3rem);
  line-height: 1.95;
  font-weight: 600;
  letter-spacing: 0.03em;
  text-shadow: 0 10px 30px color-mix(in srgb, var(--bg) 40%, transparent);
}

.detail-origin {
  margin-top: 1.4rem;
  color: var(--accent);
  font-size: 0.95rem;
  font-weight: 600;
  position: relative;
  z-index: 1;
}

.detail-tags {
  display: flex;
  gap: 0.4rem;
  flex-wrap: wrap;
  margin-top: 1rem;
  position: relative;
  z-index: 1;
}

.detail-tag {
  font-size: 0.72rem;
  color: var(--accent2);
  background: color-mix(in srgb, var(--accent2) 10%, transparent);
  border: 1px solid color-mix(in srgb, var(--accent2) 28%, transparent);
  border-radius: 999px;
  padding: 0.12rem 0.55rem;
}

.detail-actions {
  display: flex;
  gap: 0.6rem;
  flex-wrap: wrap;
  margin-top: 1.6rem;
  position: relative;
  z-index: 1;
}

.detail-section {
  margin-top: 1.35rem;
  border-left: 2px solid color-mix(in srgb, var(--accent) 38%, transparent);
}

.detail-section h2 {
  font-size: 1.05rem;
  font-weight: 700;
  color: var(--accent);
  margin-bottom: 0.8rem;
  padding-bottom: 0.6rem;
  border-bottom: 1px solid var(--rule);
}

.detail-section p {
  color: var(--ink);
  font-family: 'Noto Serif SC', 'Songti SC', 'STSong', 'SimSun', Georgia, serif;
  font-size: 0.96rem;
  line-height: 2.05;
  white-space: pre-wrap;
}

.archive-list {
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
}

.archive-item {
  display: flex;
  justify-content: space-between;
  gap: 1rem;
  font-size: 0.84rem;
}

.archive-label {
  color: var(--muted);
  flex-shrink: 0;
}

.archive-value {
  color: var(--ink);
  text-align: right;
}

.related-list {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

.related-item {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  padding: 0.7rem 0.8rem;
  border: 1px solid var(--rule);
  border-radius: 9px;
  background: color-mix(in srgb, var(--bg) 70%, transparent);
  text-decoration: none;
  transition: border-color 0.2s, transform 0.2s, background 0.2s;
}

.related-item:hover {
  border-color: color-mix(in srgb, var(--accent) 55%, var(--rule));
  background: color-mix(in srgb, var(--accent) 7%, var(--bg));
  transform: translateX(2px);
}

.related-text {
  color: var(--ink);
  font-size: 0.82rem;
  line-height: 1.6;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.related-from {
  color: var(--accent);
  font-size: 0.7rem;
}

.quote-api-desc {
  color: var(--muted);
  font-size: 0.78rem;
  line-height: 1.7;
  margin-bottom: 0.7rem;
}
</style>
