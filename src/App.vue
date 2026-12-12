<script setup>
import { onMounted, ref } from 'vue';
import { useTheme } from './composables/useTheme';
import { APP_VERSION, GITHUB_URL } from './lib/version';

const { theme, toggleTheme } = useTheme();

const nav = [
  { to: '/', label: '首页' },
  { to: '/hitokoto', label: '随机一言' },
  { to: '/wallpaper', label: '壁纸 API' },
  { to: '/pricing', label: '价格' },
  { to: '/console', label: '控制台' },
  { to: '/ai', label: 'AI 转发' },
  { to: '/cloudmail', label: '邮件 API' },
  { to: '/timeline', label: '图片 API' },
  { to: '/link-check', label: '链接检测' },
  { to: '/admin', label: '后台' },
];

const footerQuote = ref(null);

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

onMounted(loadFooterQuote);
</script>

<template>
  <header class="site-header">
    <div class="site-header-inner">
      <router-link to="/" class="brand">
        <span class="brand-mark">xy</span>
        <span class="brand-text">xiaoyiy626<span class="brand-sub">API</span></span>
      </router-link>

      <nav class="site-nav">
        <router-link v-for="item in nav" :key="item.to" :to="item.to">{{ item.label }}</router-link>
      </nav>

      <button class="theme-toggle" type="button" :title="`当前：${theme === 'dark' ? '深色' : '浅色'}主题`" @click="toggleTheme">
        <span>{{ theme === 'dark' ? '🌙' : '☀️' }}</span>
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
