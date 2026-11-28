<script setup>
import { computed, ref } from 'vue';
import { copyToClipboard } from '../lib/utils';
import { APP_VERSION } from '../lib/version';
import {
  EXAMPLES,
  PLATFORMS,
  RISK_LABELS,
  getParamRisk,
} from '../data/linkCheck';

const raw = ref('');
const analysis = ref(null);
const error = ref('');
const copiedClean = ref(false);
let copyTimer = null;

const riskHint = computed(() => {
  if (error.value) return { text: '错误', level: 'high' };
  if (!analysis.value) return { text: '等待分析…', level: '' };
  return { text: RISK_LABELS[analysis.value.summary.level], level: analysis.value.summary.level };
});

const summaryHtml = computed(() => {
  if (!analysis.value) return '';
  const { high, medium, low } = analysis.value.summary;
  if (high > 0) {
    return (
      `检测到 <strong>${high} 个高风险参数</strong>，可直接泄露社交账号身份（UID / 令牌 / 会话 ID）。` +
      (medium > 0 ? ` 另有 ${medium} 个中风险追踪参数。` : '') +
      ' 建议使用下方清洁链接分享。'
    );
  }
  if (medium > 0) {
    return (
      `检测到 <strong>${medium} 个中风险追踪参数</strong>，可追踪你的分享行为与来源。` +
      (low > 0 ? ` 另有 ${low} 个低风险参数。` : '') +
      ' 建议使用下方清洁链接分享。'
    );
  }
  if (low > 0) {
    return `检测到 <strong>${low} 个低风险参数</strong>，隐私风险较低，可放心分享。`;
  }
  return '未检测到追踪参数，该链接隐私安全。';
});

function extractUrl(text) {
  const value = text.trim();
  if (!value.startsWith('http')) {
    const match = value.match(/https?:\/\/[^\s"'<>，。！？、；：]+/i);
    if (match) return match[0];
  }
  return value;
}

function parseUrlParams(value) {
  try {
    const url = new URL(value);
    const params = [];
    url.searchParams.forEach((paramValue, key) => {
      params.push({ name: key, value: paramValue });
    });
    if (url.hash && url.hash.includes('=')) {
      const hashParams = new URLSearchParams(url.hash.replace(/^#/, '').replace(/^[^?]*\?/, ''));
      hashParams.forEach((paramValue, key) => {
        params.push({ name: key, value: paramValue, fromHash: true });
      });
    }
    return { url, params };
  } catch {
    return null;
  }
}

function detectPlatform(value) {
  const lower = value.toLowerCase();
  return PLATFORMS.find((platform) => platform.domains.some((domain) => lower.includes(domain))) || null;
}

function analyze() {
  error.value = '';
  copiedClean.value = false;

  const value = raw.value.trim();
  if (!value) {
    error.value = '请先输入链接';
    analysis.value = null;
    return;
  }

  const url = extractUrl(value);
  const parsed = parseUrlParams(url);
  if (!parsed) {
    error.value = '无法解析链接，请输入有效的 URL（以 http:// 或 https:// 开头）';
    analysis.value = null;
    return;
  }

  const platform = detectPlatform(url);
  const params = parsed.params.map((param) => {
    const rule = getParamRisk(param.name);
    return { ...param, rule, displayValue: param.value.length > 60 ? `${param.value.slice(0, 57)}...` : param.value };
  });

  const summary = { high: 0, medium: 0, low: 0 };
  params.forEach((param) => {
    if (summary[param.rule.risk] !== undefined) summary[param.rule.risk] += 1;
  });

  let clean = null;
  const trackingKeys = params.filter((param) => param.rule.risk !== 'safe' && !param.fromHash).map((param) => param.name);
  if (trackingKeys.length) {
    const cleanUrl = new URL(url);
    trackingKeys.forEach((key) => cleanUrl.searchParams.delete(key));
    let cleanText = cleanUrl.toString();
    if (cleanText.endsWith('?')) cleanText = cleanText.slice(0, -1);
    clean = { url: cleanText, removed: trackingKeys.length };
  }

  const level = summary.high > 0 ? 'high' : summary.medium > 0 ? 'medium' : 'low';
  analysis.value = {
    platform,
    hostname: parsed.url.hostname,
    params,
    summary: { ...summary, level },
    clean,
  };
}

function useExample(example) {
  raw.value = example.url;
  analyze();
}

async function copyClean() {
  if (!analysis.value?.clean) return;
  const ok = await copyToClipboard(analysis.value.clean.url);
  if (!ok) return;
  copiedClean.value = true;
  clearTimeout(copyTimer);
  copyTimer = setTimeout(() => {
    copiedClean.value = false;
  }, 1500);
}

function openExternal(url) {
  window.open(url, '_blank', 'noopener');
}

function onKeydown(event) {
  if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
    event.preventDefault();
    analyze();
  }
}
</script>

<template>
  <div class="container">
    <header class="page-header">
      <span class="header-badge">Link Check</span>
      <h1>链接隐私检测</h1>
      <p>
        粘贴社交平台分享链接，本地即时解析隐藏的追踪参数与隐私风险。<br>
        <span style="color: var(--accent2);">无需内嵌第三方，本地直接分析 + 外部工具深度检测</span>
      </p>
      <p style="font-size: 0.82rem; margin-top: 0.4rem;">
        深度检测：
        <a class="src-link" href="https://uid.ejfkdev.com" target="_blank" rel="noopener">uid.ejfkdev.com</a>
        ·
        <a class="src-link" href="https://mustbe.cool/link-detection/index.html" target="_blank" rel="noopener">mustbe.cool</a>
      </p>
    </header>

    <div class="main-content">
      <div class="panel">
        <h2 class="panel-title">链接输入</h2>

        <div class="form-group">
          <label class="form-label">分享链接</label>
          <textarea
            v-model="raw"
            class="form-input link-textarea"
            placeholder="粘贴从小红书、微博、知乎、B站、网易云等 App 复制的分享链接&#10;例如：https://www.xiaohongshu.com/discovery/item/...?xsec_token=..."
            @keydown="onKeydown"
          ></textarea>
        </div>

        <button class="btn" style="width: 100%; margin-bottom: 1rem;" @click="analyze">分析链接</button>

        <div class="form-group">
          <label class="form-label">快速示例（点击填入并分析）</label>
          <div class="example-list">
            <div v-for="item in EXAMPLES" :key="item.platform" class="example-item" :title="item.url" @click="useExample(item)">
              <span class="ex-platform">{{ item.platform }}</span>{{ item.url.length > 55 ? `${item.url.slice(0, 52)}...` : item.url }}
            </div>
          </div>
        </div>

        <div class="external-tools">
          <label class="form-label">外部深度检测工具</label>
          <div class="ext-tool-grid">
            <div class="ext-tool-card">
              <div class="ext-tool-icon">UID</div>
              <div class="ext-tool-body">
                <div class="ext-tool-name">UID 反查</div>
                <div class="ext-tool-url">uid.ejfkdev.com</div>
              </div>
              <button class="btn btn-secondary btn-sm" @click="openExternal('https://uid.ejfkdev.com')">打开 ↗</button>
            </div>
            <div class="ext-tool-card">
              <div class="ext-tool-icon">LAB</div>
              <div class="ext-tool-body">
                <div class="ext-tool-name">链接检测</div>
                <div class="ext-tool-url">mustbe.cool</div>
              </div>
              <button class="btn btn-secondary btn-sm" @click="openExternal('https://mustbe.cool/link-detection/index.html')">打开 ↗</button>
            </div>
          </div>
        </div>
      </div>

      <div class="panel">
        <h2 class="panel-title">
          <span>分析结果</span>
          <span class="risk-hint" :class="riskHint.level ? `risk-${riskHint.level}` : ''">{{ riskHint.text }}</span>
        </h2>

        <div v-if="error" class="risk-summary high">
          <span class="risk-indicator">!</span>
          <span class="risk-text"><strong>无法分析</strong><br>{{ error }}</span>
        </div>

        <div v-else-if="!analysis" class="result-placeholder">
          <div class="placeholder-icon">链</div>
          <p>粘贴分享链接后点击「分析链接」</p>
          <p class="placeholder-sub">将自动识别平台、提取追踪参数、评估隐私风险</p>
        </div>

        <div v-else>
          <div class="result-platform">
            <span
              class="platform-badge"
              :style="{ background: analysis.platform ? analysis.platform.color : 'var(--muted)' }"
            >
              {{ analysis.platform ? analysis.platform.name : '未识别平台' }}
            </span>
            <span class="platform-domain">{{ analysis.hostname }}</span>
          </div>

          <div class="risk-summary" :class="analysis.summary.level">
            <span class="risk-indicator">!</span>
            <span class="risk-text" v-html="summaryHtml"></span>
          </div>

          <template v-if="analysis.params.length">
            <div class="param-section-title">URL 参数详情（共 {{ analysis.params.length }} 个）</div>
            <table class="param-table">
              <thead>
                <tr><th>参数名</th><th>值</th><th>风险</th><th>说明</th></tr>
              </thead>
              <tbody>
                <tr v-for="(item, index) in analysis.params" :key="`${item.name}-${index}`">
                  <td class="param-name">
                    {{ item.name }}<small v-if="item.fromHash" style="color: var(--muted);"> #</small>
                  </td>
                  <td class="param-value">{{ item.displayValue }}</td>
                  <td><span class="param-risk" :class="item.rule.risk">{{ RISK_LABELS[item.rule.risk] }}</span></td>
                  <td class="param-desc">{{ item.rule.desc }}</td>
                </tr>
              </tbody>
            </table>
          </template>
          <div v-else class="param-section-title">该链接无 URL 参数</div>

          <div v-if="analysis.clean" class="clean-link-section">
            <div class="clean-link-label">清洁链接（已移除 {{ analysis.clean.removed }} 个追踪参数）</div>
            <div class="clean-link-url">{{ analysis.clean.url }}</div>
            <button class="btn btn-success btn-sm" @click="copyClean">{{ copiedClean ? '已复制' : '复制清洁链接' }}</button>
          </div>
        </div>
      </div>
    </div>

    <div class="panel info-section">
      <h2 class="panel-title">
        <span>使用说明与支持平台</span>
        <span class="version-badge">v{{ APP_VERSION }}</span>
      </h2>

      <div class="info-grid">
        <div class="info-card">
          <h3>本地分析功能</h3>
          <p>直接在浏览器中解析分享链接，不依赖任何第三方服务，无需联网即可完成基础检测。</p>
          <p class="info-sub">检测内容：</p>
          <ul class="info-list">
            <li>自动识别 21+ 社交平台</li>
            <li>提取 URL 中所有追踪参数并标注风险等级</li>
            <li>识别可能泄露账号身份的参数（UID、token、邀请码等）</li>
            <li>生成去除追踪参数的「清洁链接」</li>
            <li>提供隐私风险评级（高 / 中 / 低）</li>
          </ul>
        </div>

        <div class="info-card">
          <h3>外部深度检测</h3>
          <p>本地分析提供基础检测，如需更深入的反查账号 UID，可使用以下外部工具。</p>
          <p class="info-sub">已支持平台：</p>
          <div class="platform-tags">
            <span v-for="platform in PLATFORMS" :key="platform.id" class="platform-tag">{{ platform.name }}</span>
          </div>
        </div>
      </div>

      <div class="privacy-note">
        <strong>隐私提示：</strong>
        大多数应用在分享链接中使用<strong>身份追踪</strong>技术进行个性化推荐与广告推送，不安全的追踪代码会泄露你的社交账号。
        陌生人可借此获取你在不同平台的账号，甚至结合社工库进一步获取姓名、电话、住址等信息。
        <strong>请谨慎分享包含追踪参数的链接，建议使用清洁链接分享。</strong>
      </div>
    </div>
  </div>
</template>

<style scoped>
.risk-indicator {
  width: 26px;
  height: 26px;
  border-radius: 50%;
  display: grid;
  place-items: center;
  font-weight: 800;
  font-size: 0.85rem;
  flex-shrink: 0;
  background: var(--bg2);
  border: 1px solid currentColor;
}

.risk-summary.high .risk-indicator {
  color: var(--error);
}

.risk-summary.medium .risk-indicator {
  color: var(--warning);
}

.risk-summary.low .risk-indicator {
  color: var(--success);
}

.ext-tool-icon {
  width: 36px;
  height: 36px;
  border-radius: 9px;
  display: grid;
  place-items: center;
  background: var(--bg2);
  border: 1px solid var(--rule);
  color: var(--accent);
  font-size: 0.66rem;
  font-weight: 800;
  letter-spacing: 0.02em;
  flex-shrink: 0;
}

.placeholder-icon {
  width: 54px;
  height: 54px;
  margin: 0 auto 0.7rem;
  border-radius: 14px;
  display: grid;
  place-items: center;
  background: var(--bg);
  border: 1px solid var(--rule);
  color: var(--accent);
  font-size: 1.3rem;
  font-weight: 800;
}
</style>
