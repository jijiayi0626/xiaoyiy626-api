<script setup>
import { onMounted, ref } from 'vue';

const fallbackPlans = [
  {
    id: 'free',
    name: '免费版',
    price: 0,
    period: '永久',
    dayLimit: 100,
    minuteLimit: 5,
    keyLimit: 2,
    features: ['每日 100 次调用', '每分钟 5 次', '2 个 API Key', '随机 / 今日 / 分类 / 配对'],
  },
  {
    id: 'basic',
    name: '基础版',
    price: 19,
    period: '每月',
    dayLimit: 3000,
    minuteLimit: 60,
    keyLimit: 5,
    features: ['每日 3,000 次调用', '每分钟 60 次', '5 个 API Key', '4K 原图直链', '商用授权标注'],
    recommended: true,
  },
  {
    id: 'pro',
    name: '专业版',
    price: 59,
    period: '每月',
    dayLimit: 20000,
    minuteLimit: 240,
    keyLimit: 10,
    features: ['每日 20,000 次调用', '每分钟 240 次', '10 个 API Key', '优先更新图库', '专属客服支持'],
  },
];

const plans = ref(fallbackPlans);
const loading = ref(false);

onMounted(async () => {
  loading.value = true;
  try {
    const res = await fetch('/api/plans');
    const payload = await res.json();
    if (res.ok && Array.isArray(payload.data?.plans) && payload.data.plans.length) {
      plans.value = payload.data.plans;
    }
  } catch {
    /* 使用内置套餐 */
  } finally {
    loading.value = false;
  }
});
</script>

<template>
  <div class="container">
    <header class="page-header">
      <span class="header-badge">Pricing</span>
      <h1>价格与套餐</h1>
      <p>按调用量选择套餐，所有套餐共用同一套壁纸轮换 API 与图库资源</p>
    </header>

    <div class="pricing-note notice">
      <div class="notice-title">关于购买</div>
      <p>
        当前采用「后台生成兑换码」的方式开通套餐，不接入在线支付。选择套餐后联系管理员获取兑换码，
        在 <router-link to="/console">开发者控制台</router-link> 输入兑换码即可立即生效，时长可叠加。
      </p>
    </div>

    <div class="plan-grid">
      <article
        v-for="plan in plans"
        :key="plan.id"
        class="plan-card"
        :class="{ featured: plan.recommended }"
      >
        <div v-if="plan.recommended" class="plan-ribbon">推荐</div>
        <h2 class="plan-name">{{ plan.name }}</h2>
        <div class="plan-price">
          <span class="plan-currency">¥</span>
          <span class="plan-amount">{{ plan.price }}</span>
          <span class="plan-period">/ {{ plan.period }}</span>
        </div>
        <ul class="plan-features">
          <li v-for="feature in plan.features" :key="feature">{{ feature }}</li>
        </ul>
        <router-link class="btn plan-cta" :class="{ 'btn-secondary': !plan.recommended }" to="/console">
          {{ plan.price === 0 ? '注册后免费使用' : '获取兑换码' }}
        </router-link>
      </article>
    </div>

    <div class="panel" style="margin-top: 1.75rem;">
      <h2 class="panel-title">套餐对比</h2>
      <div style="overflow-x: auto;">
        <table class="compare-table">
          <thead>
            <tr>
              <th>能力</th>
              <th v-for="plan in plans" :key="plan.id">{{ plan.name }}</th>
            </tr>
          </thead>
          <tbody>
            <tr>
              <td>每日调用额度</td>
              <td v-for="plan in plans" :key="plan.id">{{ plan.dayLimit.toLocaleString() }}</td>
            </tr>
            <tr>
              <td>每分钟请求上限</td>
              <td v-for="plan in plans" :key="plan.id">{{ plan.minuteLimit }}</td>
            </tr>
            <tr>
              <td>API Key 数量</td>
              <td v-for="plan in plans" :key="plan.id">{{ plan.keyLimit }}</td>
            </tr>
            <tr>
              <td>随机 / 今日 / 分类 / 配对</td>
              <td v-for="plan in plans" :key="plan.id">支持</td>
            </tr>
            <tr>
              <td>用量统计与控制台</td>
              <td v-for="plan in plans" :key="plan.id">支持</td>
            </tr>
            <tr>
              <td>图片授权信息</td>
              <td v-for="plan in plans" :key="plan.id">{{ plan.id === 'free' ? '基础' : '完整' }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>

    <div class="pricing-benefits">
      <div class="benefit-card">
        <h3>合法图库</h3>
        <p>仅收录管理员自建图库与明确标注授权的公共图源，不抓取禁止商用的第三方壁纸站。</p>
      </div>
      <div class="benefit-card">
        <h3>额度透明</h3>
        <p>每个 API Key 独立计量，控制台实时查看今日调用量、剩余额度和每分钟限流状态。</p>
      </div>
      <div class="benefit-card">
        <h3>随时升级</h3>
        <p>兑换码开通后立即生效；同套餐续费会在原到期时间上叠加，不浪费剩余时长。</p>
      </div>
    </div>

    <p class="pricing-footnote">
      套餐价格与额度可由后台随时调整。免费版适合调试与个人项目，商业项目建议使用基础版或专业版。
    </p>
  </div>
</template>

<style scoped>
.pricing-note {
  margin-bottom: 1.5rem;
}

.pricing-note p {
  color: var(--muted);
  font-size: 0.86rem;
  line-height: 1.8;
}

.plan-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 1.25rem;
  align-items: stretch;
}

@media (max-width: 900px) {
  .plan-grid {
    grid-template-columns: 1fr;
  }
}

.plan-card {
  position: relative;
  background: var(--bg2);
  border: 1px solid var(--rule);
  border-radius: 16px;
  padding: 1.75rem 1.5rem;
  display: flex;
  flex-direction: column;
  overflow: hidden;
}

.plan-card.featured {
  border-color: var(--accent);
  box-shadow: 0 16px 40px color-mix(in srgb, var(--accent) 16%, transparent);
}

.plan-ribbon {
  position: absolute;
  top: 0;
  right: 0;
  background: var(--accent);
  color: #fff;
  font-size: 0.68rem;
  font-weight: 700;
  padding: 0.28rem 0.9rem;
  border-bottom-left-radius: 10px;
}

.plan-name {
  font-size: 1.1rem;
  font-weight: 700;
  color: var(--ink);
}

.plan-price {
  margin: 0.9rem 0 1.2rem;
  display: flex;
  align-items: baseline;
  gap: 0.2rem;
}

.plan-currency {
  color: var(--accent);
  font-size: 1rem;
  font-weight: 700;
}

.plan-amount {
  font-size: 2.4rem;
  font-weight: 800;
  color: var(--accent);
  line-height: 1;
  font-family: 'SF Mono', Monaco, Consolas, monospace;
}

.plan-period {
  color: var(--muted);
  font-size: 0.78rem;
  margin-left: 0.25rem;
}

.plan-features {
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  margin-bottom: 1.5rem;
  flex: 1;
}

.plan-features li {
  color: var(--muted);
  font-size: 0.84rem;
  line-height: 1.6;
  padding-left: 1.15rem;
  position: relative;
}

.plan-features li::before {
  content: '✓';
  position: absolute;
  left: 0;
  color: var(--accent2);
  font-weight: 700;
}

.plan-cta {
  width: 100%;
  text-align: center;
  text-decoration: none;
}

.compare-table td,
.compare-table th {
  font-size: 0.82rem;
}

.compare-table td:not(:first-child),
.compare-table th:not(:first-child) {
  text-align: center;
}

.compare-table tbody tr:hover {
  background: color-mix(in srgb, var(--accent) 6%, transparent);
}

.pricing-benefits {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 1.25rem;
  margin-top: 1.75rem;
}

@media (max-width: 900px) {
  .pricing-benefits {
    grid-template-columns: 1fr;
  }
}

.benefit-card {
  background: var(--bg2);
  border: 1px solid var(--rule);
  border-radius: 12px;
  padding: 1.2rem 1.3rem;
}

.benefit-card h3 {
  color: var(--accent);
  font-size: 0.95rem;
  margin-bottom: 0.5rem;
}

.benefit-card p {
  color: var(--muted);
  font-size: 0.82rem;
  line-height: 1.75;
}

.pricing-footnote {
  text-align: center;
  color: var(--muted);
  font-size: 0.78rem;
  margin-top: 2rem;
  line-height: 1.8;
}
</style>
