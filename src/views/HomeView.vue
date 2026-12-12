<script setup>
import { onMounted, ref } from 'vue';
import { APP_VERSION, SITE_DOMAIN, GITHUB_URL } from '../lib/version';

const featuredQuote = ref(null);
const quoteCount = ref(0);

async function loadFeaturedQuote() {
  try {
    const res = await fetch(`/api/quote/random?ts=${Date.now()}`);
    const payload = await res.json().catch(() => ({}));
    if (res.ok && payload.data?.id) featuredQuote.value = payload.data;
  } catch {
    /* 句子库为空时隐藏 */
  }
}

async function loadQuoteStats() {
  try {
    const res = await fetch('/api/hitokoto/stats');
    const payload = await res.json().catch(() => ({}));
    if (res.ok && payload.data?.customCount) quoteCount.value = payload.data.customCount;
  } catch {
    /* 忽略统计失败 */
  }
}

onMounted(() => {
  loadFeaturedQuote();
  loadQuoteStats();
});

const modules = [
  {
    to: '/wallpaper',
    icon: '壁',
    color: '#8b5cf6',
    title: '壁纸轮换 API',
    desc: '商业化壁纸接口：每日一图、随机壁纸、分类筛选与桌面 / 锁屏配对，API Key 鉴权、独立额度与用量统计。',
    tags: ['API Key', '4K 原图', '每日轮换', '商用授权'],
    action: '进入产品页',
  },
  {
    to: '/hitokoto',
    icon: '言',
    color: '#3b82f6',
    title: '随机一言 API',
    desc: '随机返回一句动漫、文学、诗词或网易云热评，支持 12 个分类组合与 JSON / 纯文本两种返回格式。',
    tags: ['无需授权', '12 分类', 'CORS', '详情页'],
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
    to: '/pricing',
    icon: '价',
    color: '#f59e0b',
    title: '价格与套餐',
    desc: '免费版、基础版、专业版三档套餐，按每日额度与每分钟限流区分，兑换码开通，不接入在线支付。',
    tags: ['免费额度', '兑换码', '限流', '用量透明'],
    action: '查看价格',
  },
  {
    to: '/console',
    icon: '控',
    color: '#0ea5e9',
    title: '开发者控制台',
    desc: '注册登录、创建与撤销 API Key、查看每个 Key 的今日调用量、剩余额度与兑换套餐。',
    tags: ['注册登录', 'API Key', '用量统计', '套餐兑换'],
    action: '进入控制台',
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
    desc: '维护一言库与壁纸库，管理用户、API Key 与兑换码，配置 OpenAI 兼容通道、轮询策略与定时测活。',
    tags: ['一言库', '壁纸库', '用户 / Key', 'AI 通道'],
    action: '进入后台',
  },
];

const endpoints = [
  { method: 'GET', path: '/api/v1/wallpaper/random', desc: '随机壁纸（API Key 鉴权）' },
  { method: 'GET', path: '/api/v1/wallpaper/today', desc: '每日一图（API Key 鉴权）' },
  { method: 'GET', path: '/api/quote/random', desc: '随机精选句子，返回详情页地址' },
  { method: 'GET', path: '/api/quote/:id', desc: '句子详情：出处、赏析、背景与相关推荐' },
  { method: 'POST', path: '/api/auth/register', desc: '注册账号并获取用户会话' },
  { method: 'GET', path: '/api/account/overview', desc: '控制台：套餐、Key 与今日用量' },
  { method: 'GET', path: '/api/hitokoto', desc: '随机一言，转发 v1.hitokoto.cn' },
  { method: 'POST', path: '/api/ai/chat', desc: '统一对话接口，支持 SSE 流式与 JSON' },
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
        基于 Vue 3 构建的接口文档、在线调试与商业化 API 平台，部署于 Cloudflare Workers。
        壁纸轮换、精选句子、AI 转发、邮件与链接隐私检测，一个站点全部搞定。
      </p>

      <div class="home-stats">
        <div class="home-stat">
          <div class="stat-value">{{ modules.length }}</div>
          <div class="stat-label">功能模块</div>
        </div>
        <div class="home-stat">
          <div class="stat-value">{{ quoteCount || '1000+' }}</div>
          <div class="stat-label">精选句子</div>
        </div>
        <div class="home-stat">
          <div class="stat-value">30+</div>
          <div class="stat-label">API 接口</div>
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

    <section v-if="featuredQuote" class="home-quote">
      <div class="home-quote-head">
        <span class="home-quote-label">今日一句</span>
        <span class="home-quote-tag">{{ featuredQuote.typeName }}</span>
      </div>
      <router-link :to="`/quote/${featuredQuote.id}`" class="home-quote-text">
        “{{ featuredQuote.text }}”
      </router-link>
      <div class="home-quote-foot">
        <span class="home-quote-meta">
          —— {{ featuredQuote.from_who || '佚名' }}
          <template v-if="featuredQuote.from">《{{ featuredQuote.from }}》</template>
          <template v-if="featuredQuote.dynasty"> · {{ featuredQuote.dynasty }}</template>
        </span>
        <div class="home-quote-actions">
          <router-link class="btn btn-secondary btn-sm" :to="`/quote/${featuredQuote.id}`">查看出处与赏析</router-link>
          <button class="btn btn-secondary btn-sm" @click="loadFeaturedQuote">换一句</button>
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
