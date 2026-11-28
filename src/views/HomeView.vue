<script setup>
import { APP_VERSION, SITE_DOMAIN, GITHUB_URL } from '../lib/version';

const modules = [
  {
    to: '/hitokoto',
    icon: '言',
    color: '#3b82f6',
    title: '随机一言 API',
    desc: '随机返回一句动漫、文学、诗词或网易云热评，支持 12 个分类组合与 JSON / 纯文本两种返回格式。',
    tags: ['无需授权', '12 分类', 'CORS', 'JSON / text'],
    action: '进入调试',
  },
  {
    to: '/ai',
    icon: 'AI',
    color: '#10b981',
    title: 'AI 转发 API',
    desc: '统一的对话转发接口，支持 OpenAI 兼容上游与 Cloudflare Workers AI，SSE 流式输出，密钥只保存在 Worker 环境变量中。',
    tags: ['OpenAI 兼容', 'SSE 流式', 'Workers AI', '密钥保护'],
    action: '开始对话',
  },
  {
    to: '/cloudmail',
    icon: '邮',
    color: '#f59e0b',
    title: 'Cloud Mail API',
    desc: '邮件云服务的在线测试台，覆盖 Public Token 生成、邮件查询、用户登录与邮件发送，附五种语言调用示例。',
    tags: ['邮件发送', '邮件查询', 'Public / JWT', 'SDK'],
    action: '进入测试',
  },
  {
    to: '/timeline',
    icon: '图',
    color: '#8b5cf6',
    title: 'Timeline 图片 API',
    desc: '拾光、必应、NASA、Unsplash 等 11 个图源，支持随机一图、今日一图、分类数据与图片直链。',
    tags: ['11 图源', '随机 / 今日', 'JSON / 图片直链', '免授权'],
    action: '进入测试',
  },
  {
    to: '/link-check',
    icon: '链',
    color: '#ef4444',
    title: '链接隐私检测',
    desc: '本地解析社交平台分享链接中的追踪参数，识别 21+ 平台并评估隐私风险，一键生成去追踪的清洁链接。',
    tags: ['21+ 平台', '风险评级', '清洁链接', '纯本地'],
    action: '进入工具',
  },
  {
    to: '/admin',
    icon: '管',
    color: '#0ea5e9',
    title: '后台管理',
    desc: '维护自定义一言库与图库，配置 OpenAI 兼容通道、轮询策略与定时测活，所有配置实时生效。',
    tags: ['一言库', '图库', 'AI 通道', '测活'],
    action: '进入后台',
  },
];

const endpoints = [
  { method: 'GET', path: '/api/hitokoto', desc: '随机一言，转发 v1.hitokoto.cn' },
  { method: 'GET', path: '/api/ai/models', desc: '返回当前 AI 运行模式与可用模型' },
  { method: 'POST', path: '/api/ai/chat', desc: '统一对话接口，支持 SSE 流式与 JSON' },
  { method: 'POST', path: '/api/ai/chat/completions', desc: 'OpenAI 兼容的对话转发接口' },
  { method: 'GET', path: '/api/version', desc: '服务名称、版本号与启用功能' },
];
</script>

<template>
  <div class="container">
    <section class="home-hero">
      <span class="header-badge">Beta v{{ APP_VERSION }}</span>
      <h1>xiaoyiy626 API</h1>
      <div class="home-domain">{{ SITE_DOMAIN }}</div>
      <p class="home-subtitle">
        基于 Vue 3 构建的接口文档与在线调试平台，部署于 Cloudflare Workers。
        随机一言、AI 转发、邮件、图片与链接隐私检测，一个站点全部搞定。
      </p>

      <div class="home-stats">
        <div class="home-stat">
          <div class="stat-value">{{ modules.length }}</div>
          <div class="stat-label">功能模块</div>
        </div>
        <div class="home-stat">
          <div class="stat-value">2</div>
          <div class="stat-label">新增 API</div>
        </div>
        <div class="home-stat">
          <div class="stat-value">Vue 3</div>
          <div class="stat-label">前端框架</div>
        </div>
        <div class="home-stat">
          <div class="stat-value">Workers</div>
          <div class="stat-label">运行环境</div>
        </div>
      </div>
    </section>

    <div class="modules-grid">
      <router-link v-for="item in modules" :key="item.to" :to="item.to" class="module-card">
        <div class="card-icon" :style="{ color: item.color }">{{ item.icon }}</div>
        <h3>{{ item.title }}</h3>
        <p class="card-desc">{{ item.desc }}</p>
        <div class="card-features">
          <span v-for="tag in item.tags" :key="tag" class="feature-tag">{{ tag }}</span>
        </div>
        <div class="card-link">{{ item.action }}</div>
      </router-link>
    </div>

    <div class="panel" style="margin-top: 1.5rem;">
      <div class="home-section-title">
        <h2>API 快速索引</h2>
        <a :href="GITHUB_URL" target="_blank" rel="noopener" style="font-size: 0.8rem;">查看源码 →</a>
      </div>
      <table class="endpoint-table">
        <thead>
          <tr>
            <th>接口</th>
            <th>说明</th>
          </tr>
        </thead>
        <tbody>
          <tr v-for="ep in endpoints" :key="ep.path">
            <td><span class="method">{{ ep.method }}</span>{{ ep.path }}</td>
            <td>{{ ep.desc }}</td>
          </tr>
        </tbody>
      </table>
    </div>

    <p class="home-bottom-note">
      API 基地址 <code>{{ SITE_DOMAIN }}</code>，所有接口均支持跨域调用。<br>
      AI 转发默认使用 Cloudflare Workers AI，可通过环境变量接入任意 OpenAI 兼容上游。
    </p>
  </div>
</template>

<style scoped>
.card-icon {
  font-size: 1.9rem;
  margin-bottom: 0.7rem;
  font-weight: 800;
  line-height: 1.2;
  letter-spacing: -0.02em;
}
</style>
