<script setup>
import { onMounted, onUnmounted, ref, watch } from 'vue';
import { useRoute } from 'vue-router';
import { useTheme } from './composables/useTheme';
import { APP_VERSION, GITHUB_URL } from './lib/version';

const { theme, toggleTheme } = useTheme();
const route = useRoute();

const navGroups = [
  {
    key: 'daily',
    label: '每日内容',
    items: [
      { to: '/hitokoto', label: '每日一句', desc: '随机一言 · 1280 条句子' },
      { to: '/wallpaper', label: '每日一图', desc: '壁纸轮换 · API Key' },
      { to: '/gallery', label: '壁纸图库', desc: '分类筛选 · 授权可查' },
    ],
  },
  {
    key: 'tools',
    label: '实用工具',
    items: [
      { to: '/ai', label: 'AI 转发', desc: 'OpenAI 兼容 · SSE' },
      { to: '/cloudmail', label: '邮件 API', desc: 'CloudMail 查询' },
      { to: '/timeline', label: '图片 API', desc: '每日图源' },
      { to: '/link-check', label: '链接检测', desc: '隐私与追踪参数' },
    ],
  },
  {
    key: 'account',
    label: '用户',
    items: [
      { to: '/console', label: '开发者控制台', desc: 'API Key · 用量 · 兑换' },
      { to: '/admin', label: '后台管理', desc: '句子 / 壁纸 / 用户' },
    ],
  },
];

const openGroup = ref('');
const footerQuote = ref(null);

function toggleGroup(key) {
  openGroup.value = openGroup.value === key ? '' : key;
}

function closeGroups() {
  openGroup.value = '';
}

async function loadFooterQuote() {
  try {
    const res = await fetch('/api/quote/random');
    if (!res.ok) return;
    const payload = await res.json();
    if (payload?.data?.id) footerQuote.value = payload.data;
  } catch {
    /* 句子库为空时静默隐藏 */
  }
}

onMounted(() => {
  loadFooterQuote();
  document.addEventListener('click', handleDocumentClick);
});
onUnmounted(() => {
  document.removeEventListener('click', handleDocumentClick);
});
watch(() => route.path, closeGroups);

function handleDocumentClick(event) {
  if (!event.target.closest('.nav-group')) closeGroups();
}
</script>

<template>
  <header class="site-header">
    <div class="site-header-inner">
      <router-link to="/" class="brand">
        <span class="brand-mark">xy</span>
        <span class="brand-text">xiaoyiy626<span class="brand-sub">API</span></span>
      </router-link>

      <nav class="site-nav">
        <router-link to="/" class="nav-top-link">首页</router-link>

        <div
          v-for="group in navGroups"
          :key="group.key"
          class="nav-group"
          :class="{ open: openGroup === group.key }"
        >
          <button
            type="button"
            class="nav-group-toggle"
            :aria-expanded="openGroup === group.key"
            @click="toggleGroup(group.key)"
          >
            {{ group.label }}
            <span class="nav-caret">▾</span>
          </button>

          <div v-show="openGroup === group.key" class="nav-dropdown">
            <router-link
              v-for="item in group.items"
              :key="item.to"
              :to="item.to"
              class="nav-dropdown-item"
              @click="closeGroups"
            >
              <span class="nav-item-label">{{ item.label }}</span>
              <span class="nav-item-desc">{{ item.desc }}</span>
            </router-link>
          </div>
        </div>

        <router-link to="/pricing" class="nav-top-link">价格</router-link>
      </nav>

      <button class="theme-toggle" type="button" :title="`当前：${theme === 'dark' ? '深色' : '浅色'}主题`" @click="toggleTheme">
        <svg v-if="theme === 'dark'" class="theme-icon" viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M20 14.5A8.5 8.5 0 0 1 9.5 4a8.5 8.5 0 1 0 10.5 10.5Z"
            fill="none"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linejoin="round"
          />
        </svg>
        <svg v-else class="theme-icon" viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="4.2" fill="none" stroke="currentColor" stroke-width="1.7" />
          <path
            d="M12 2.6v2.2M12 19.2v2.2M4.6 12H2.4M21.6 12h-2.2M6.4 6.4 4.8 4.8M19.2 19.2l-1.6-1.6M17.6 6.4l1.6-1.6M4.8 19.2l1.6-1.6"
            fill="none"
            stroke="currentColor"
            stroke-width="1.7"
            stroke-linecap="round"
          />
        </svg>
        <span class="theme-label">{{ theme === 'dark' ? '深色' : '浅色' }}</span>
      </button>
    </div>
  </header>

  <main class="site-main">
    <router-view v-slot="{ Component }">
      <transition name="page" mode="out-in">
        <component :is="Component" />
      </transition>
    </router-view>
  </main>

  <footer class="site-footer">
    <div v-if="footerQuote" class="footer-quote">
      <router-link :to="`/quote/${footerQuote.id}`" class="footer-quote-link">
        <span class="footer-quote-mark">“</span>
        <span class="footer-quote-text">{{ footerQuote.text }}</span>
        <span v-if="footerQuote.from || footerQuote.from_who" class="footer-quote-meta">
          —— {{ footerQuote.from_who || '佚名' }}
          <template v-if="footerQuote.from">《{{ footerQuote.from }}》</template>
        </span>
      </router-link>
      <span class="footer-quote-hint">点击查看出处与赏析 →</span>
    </div>

    <div class="site-footer-inner">
      <span>© 2024-2026 xiaoyiy626 · MIT License · v{{ APP_VERSION }}</span>
      <span>
        <a :href="GITHUB_URL" target="_blank" rel="noopener">GitHub</a>
        <span style="margin: 0 0.5rem; opacity: 0.5;">·</span>
        <a href="https://api.inumc.dpdns.org" target="_blank" rel="noopener">api.inumc.dpdns.org</a>
      </span>
    </div>
  </footer>
</template>

<style scoped>
.site-nav {
  overflow: visible;
}

.nav-group {
  position: relative;
}

.nav-group-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  background: transparent;
  border: 1px solid transparent;
  border-radius: 8px;
  padding: 0.45rem 0.72rem;
  color: var(--muted);
  font-size: 0.85rem;
  font-weight: 600;
  font-family: inherit;
  white-space: nowrap;
  cursor: pointer;
  transition: color 0.2s, background 0.2s, border-color 0.2s;
}

.nav-group-toggle:hover,
.nav-group.open .nav-group-toggle {
  color: var(--ink);
  background: color-mix(in srgb, var(--bg2) 80%, transparent);
  border-color: var(--rule);
}

.nav-group.open .nav-group-toggle {
  color: var(--accent);
  border-color: color-mix(in srgb, var(--accent) 30%, transparent);
}

.nav-caret {
  font-size: 0.66rem;
  opacity: 0.7;
  transition: transform 0.2s;
}

.nav-group.open .nav-caret {
  transform: rotate(180deg);
}

.nav-dropdown {
  position: absolute;
  top: calc(100% + 8px);
  left: 0;
  z-index: 70;
  min-width: 235px;
  padding: 0.4rem;
  display: flex;
  flex-direction: column;
  gap: 0.12rem;
  background: color-mix(in srgb, var(--bg2) 96%, transparent);
  border: 1px solid var(--rule);
  border-radius: 12px;
  box-shadow: var(--shadow-lg);
  backdrop-filter: blur(18px);
}

.nav-dropdown-item {
  display: flex;
  flex-direction: column;
  gap: 0.08rem;
  padding: 0.5rem 0.65rem;
  border-radius: 8px;
  border: 1px solid transparent;
  text-decoration: none;
  white-space: normal;
  transition: background 0.18s, border-color 0.18s;
}

.nav-dropdown-item:hover {
  background: color-mix(in srgb, var(--accent) 7%, var(--bg));
  border-color: var(--rule);
}

.nav-item-label {
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--ink);
  line-height: 1.3;
}

.nav-item-desc {
  font-size: 0.68rem;
  color: var(--muted);
  line-height: 1.35;
}

.nav-dropdown-item.router-link-active .nav-item-label {
  color: var(--accent);
}

@media (max-width: 820px) {
  .site-nav {
    overflow: visible;
    flex-wrap: wrap;
  }

  .nav-group {
    position: static;
  }

  .nav-dropdown {
    position: static;
    width: 100%;
    margin-top: 0.2rem;
    box-shadow: none;
    background: color-mix(in srgb, var(--bg) 70%, transparent);
  }
}

.page-enter-active,
.page-leave-active {
  transition: opacity 0.22s ease, transform 0.22s ease;
}

.page-enter-from {
  opacity: 0;
  transform: translateY(8px);
}

.page-leave-to {
  opacity: 0;
  transform: translateY(-4px);
}

.footer-quote {
  max-width: 1200px;
  margin: 0 auto;
  padding: 1.5rem 1.5rem 0.2rem;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.35rem;
}

.footer-quote-link {
  display: inline-flex;
  align-items: baseline;
  gap: 0.45rem;
  flex-wrap: wrap;
  justify-content: center;
  text-decoration: none;
  color: var(--muted);
  font-size: 0.88rem;
  line-height: 1.75;
  padding: 0.65rem 1.2rem;
  border-radius: 14px;
  border: 1px solid var(--rule);
  background: color-mix(in srgb, var(--bg2) 66%, transparent);
  box-shadow: var(--shadow-sm);
  transition: border-color 0.2s, background 0.2s, color 0.2s, transform 0.2s;
}

.footer-quote-link:hover {
  border-color: color-mix(in srgb, var(--accent) 45%, var(--rule));
  background: color-mix(in srgb, var(--bg2) 92%, transparent);
  color: var(--ink);
  transform: translateY(-1px);
}

.footer-quote-mark {
  color: var(--accent3);
  font-size: 1.35rem;
  line-height: 1;
  font-family: Georgia, 'Times New Roman', serif;
}

.footer-quote-text {
  color: var(--ink);
  font-family: 'Noto Serif SC', 'Songti SC', 'STSong', 'SimSun', Georgia, serif;
  letter-spacing: 0.02em;
}

.footer-quote-meta {
  color: var(--accent);
  font-size: 0.78rem;
}

.footer-quote-hint {
  font-size: 0.7rem;
  color: var(--muted);
  opacity: 0.72;
  letter-spacing: 0.04em;
}
</style>
