<script setup>
import { ref } from 'vue';
import { copyToClipboard } from '../lib/utils';
import { APP_VERSION } from '../lib/version';

const props = defineProps({
  tabs: { type: Array, required: true },
  tip: { type: String, default: '' },
  showBadge: { type: Boolean, default: true },
});

const active = ref(props.tabs[0]?.key || '');
const copiedKey = ref('');
let timer = null;

function selectTab(key) {
  active.value = key;
}

async function copyCode(tab) {
  const ok = await copyToClipboard(tab.code);
  if (!ok) return;
  copiedKey.value = tab.key;
  clearTimeout(timer);
  timer = setTimeout(() => {
    copiedKey.value = '';
  }, 1500);
}
</script>

<template>
  <div class="panel code-examples">
    <h2 class="panel-title">
      <span>代码调用示例</span>
      <span v-if="showBadge" class="version-badge">v{{ APP_VERSION }}</span>
    </h2>

    <div class="code-tabs">
      <button
        v-for="tab in tabs"
        :key="tab.key"
        class="code-tab-btn"
        :class="{ active: active === tab.key }"
        @click="selectTab(tab.key)"
      >
        {{ tab.label }}
      </button>
    </div>

    <div v-for="tab in tabs" :key="tab.key" v-show="active === tab.key" class="code-content">
      <div class="code-label" :style="copiedKey === tab.key ? 'color: var(--accent);' : ''">
        {{ copiedKey === tab.key ? '已复制!' : tab.labelText || '点击代码块复制' }}
      </div>
      <pre :title="'点击复制 ' + tab.label" @click="copyCode(tab)"><code>{{ tab.code }}</code></pre>
    </div>

    <p v-if="tip" class="code-tip" v-html="tip"></p>
  </div>
</template>
