<script setup>
import { useTheme } from './composables/useTheme';
import { APP_VERSION, GITHUB_URL } from './lib/version';

const { theme, toggleTheme } = useTheme();

const nav = [
  { to: '/', label: '首页' },
  { to: '/hitokoto', label: '随机一言' },
  { to: '/ai', label: 'AI 转发' },
  { to: '/cloudmail', label: '邮件 API' },
  { to: '/timeline', label: '图片 API' },
  { to: '/link-check', label: '链接检测' },
  { to: '/admin', label: '后台' },
];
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
    <router-view />
  </main>

  <footer class="site-footer">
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
