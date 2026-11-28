<script setup>
import { computed, nextTick, onMounted, ref } from 'vue';
import CodeExamples from '../components/CodeExamples.vue';

const aiMode = ref('loading');
const models = ref([]);
const defaultModel = ref('');
const model = ref('');
const systemPrompt = ref('你是一个简洁、友好的中文 AI 助手。');
const temperature = ref(0.7);
const maxTokens = ref(512);
const accessToken = ref(localStorage.getItem('ai_access_token') || '');
const messages = ref([]);
const input = ref('');
const streaming = ref(false);
const loadingModels = ref(false);
const error = ref('');
const messagesEl = ref(null);
let abortController = null;

const modeLabel = computed(() => {
  if (aiMode.value === 'workers-ai') return 'Workers AI';
  if (aiMode.value === 'pool') return 'OpenAI 轮询';
  if (aiMode.value === 'openai') return 'OpenAI 兼容';
  if (aiMode.value === 'none') return '未配置';
  return '加载中';
});

const canSend = computed(() => !streaming.value && aiMode.value !== 'none' && input.value.trim().length > 0);

const suggestions = [
  '用三句话介绍这个 API 站点',
  '写一个 Cloudflare Worker 的 Hello World',
  '解释一下什么是 SSE 流式输出',
];

function authHeaders() {
  const headers = { 'Content-Type': 'application/json' };
  const token = accessToken.value.trim();
  if (token) headers.Authorization = `Bearer ${token}`;
  return headers;
}

function persistToken() {
  try {
    if (accessToken.value.trim()) {
      localStorage.setItem('ai_access_token', accessToken.value.trim());
    } else {
      localStorage.removeItem('ai_access_token');
    }
  } catch {
    /* ignore */
  }
}

function scrollBottom() {
  nextTick(() => {
    const el = messagesEl.value;
    if (el) el.scrollTop = el.scrollHeight;
  });
}

async function loadModels() {
  loadingModels.value = true;
  error.value = '';
  try {
    const res = await fetch('/api/ai/models', { headers: authHeaders() });
    const data = await res.json();
    if (!res.ok) throw new Error(data.message || `加载模型失败（${res.status}）`);
    aiMode.value = data.data.mode;
    defaultModel.value = data.data.defaultModel || '';
    models.value = data.data.models || [];
    model.value = defaultModel.value || models.value[0]?.id || '';
    if (aiMode.value === 'none') {
      error.value = data.data.message || 'AI 服务未配置';
    }
  } catch (err) {
    aiMode.value = 'none';
    error.value = err.name === 'TypeError' ? '无法连接 AI 接口，请检查网络或访问密钥' : err.message;
  } finally {
    loadingModels.value = false;
  }
}

function useSuggestion(text) {
  input.value = text;
}

function onEnter(event) {
  if (event.isComposing) return;
  event.preventDefault();
  send();
}

async function send() {
  const text = input.value.trim();
  if (!text || streaming.value || aiMode.value === 'none') return;

  error.value = '';
  messages.value.push({ role: 'user', content: text });
  messages.value.push({ role: 'assistant', content: '', pending: true });
  const assistant = messages.value[messages.value.length - 1];
  input.value = '';
  streaming.value = true;
  scrollBottom();

  const payloadMessages = [];
  if (systemPrompt.value.trim()) {
    payloadMessages.push({ role: 'system', content: systemPrompt.value.trim() });
  }
  for (const item of messages.value.slice(0, -1)) {
    payloadMessages.push({ role: item.role, content: item.content });
  }

  abortController = new AbortController();

  try {
    const res = await fetch('/api/ai/chat', {
      method: 'POST',
      headers: authHeaders(),
      body: JSON.stringify({
        model: model.value.trim() || undefined,
        messages: payloadMessages,
        temperature: Number(temperature.value),
        max_tokens: Number(maxTokens.value),
        stream: true,
      }),
      signal: abortController.signal,
    });

    if (!res.ok) {
      let message = `请求失败（${res.status}）`;
      try {
        const data = await res.json();
        message = data.message || message;
      } catch {
        /* ignore */
      }
      throw new Error(message);
    }

    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('text/event-stream')) {
      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        let index;
        while ((index = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, index).trim();
          buffer = buffer.slice(index + 1);
          if (!line.startsWith('data:')) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === '[DONE]') continue;

          let obj;
          try {
            obj = JSON.parse(payload);
          } catch {
            continue;
          }
          if (obj.error) {
            throw new Error(typeof obj.error === 'string' ? obj.error : obj.error.message || 'AI 返回错误');
          }
          if (obj.delta) {
            assistant.content += obj.delta;
            scrollBottom();
          }
        }
      }
    } else {
      const data = await res.json();
      if (data.code !== 200) throw new Error(data.message || 'AI 请求失败');
      assistant.content = data.data?.reply || '';
    }

    if (!assistant.content) assistant.content = '（空响应）';
  } catch (err) {
    if (err.name === 'AbortError') {
      assistant.content = assistant.content ? `${assistant.content}\n\n[已停止]` : '（已停止）';
    } else {
      error.value = err.message || '请求失败';
      if (!assistant.content) {
        const index = messages.value.indexOf(assistant);
        if (index >= 0) messages.value.splice(index, 1);
      }
    }
  } finally {
    assistant.pending = false;
    streaming.value = false;
    abortController = null;
    scrollBottom();
  }
}

function stop() {
  if (abortController) abortController.abort();
}

function clearChat() {
  if (streaming.value) stop();
  messages.value = [];
  error.value = '';
}

onMounted(loadModels);

const codeTabs = [
  {
    key: 'curl',
    label: 'cURL',
    labelText: '统一对话接口',
    code: `# 非流式
curl -X POST "https://api.inumc.dpdns.org/api/ai/chat" \\
  -H "Content-Type: application/json" \\
  -d '{
    "message": "你好，介绍一下你自己",
    "model": "@cf/meta/llama-4-scout-17b-16e-instruct",
    "max_tokens": 512
  }'

# 流式：加 "stream": true 即返回 SSE`,
  },
  {
    key: 'openai',
    label: 'OpenAI 兼容',
    labelText: 'OpenAI 兼容接口',
    code: `curl -X POST "https://api.inumc.dpdns.org/api/ai/chat/completions" \\
  -H "Content-Type: application/json" \\
  -d '{
    "model": "@cf/meta/llama-4-scout-17b-16e-instruct",
    "messages": [
      {"role": "system", "content": "你是一个有用的助手"},
      {"role": "user", "content": "你好"}
    ],
    "stream": false
  }'`,
  },
  {
    key: 'stream',
    label: 'JavaScript SSE',
    labelText: '浏览器端流式读取',
    code: `const res = await fetch('https://api.inumc.dpdns.org/api/ai/chat', {
  method: 'POST',
  headers: { 'Content-Type': 'application/json' },
  body: JSON.stringify({
    message: '写一首关于秋天的短诗',
    stream: true,
  }),
});

const reader = res.body.getReader();
const decoder = new TextDecoder();
let buffer = '';

while (true) {
  const { done, value } = await reader.read();
  if (done) break;
  buffer += decoder.decode(value, { stream: true });

  const lines = buffer.split('\\n');
  buffer = lines.pop();
  for (const line of lines) {
    if (!line.startsWith('data:')) continue;
    const payload = line.slice(5).trim();
    if (!payload || payload === '[DONE]') continue;
    const { delta } = JSON.parse(payload);
    if (delta) process.stdout.write(delta);
  }
}`,
  },
  {
    key: 'python',
    label: 'Python',
    labelText: 'Python requests',
    code: `import requests

r = requests.post(
    'https://api.inumc.dpdns.org/api/ai/chat',
    json={
        'messages': [
            {'role': 'user', 'content': '用一句话介绍 Cloudflare Workers'}
        ],
        'max_tokens': 256,
        'stream': False,
    },
    timeout=60,
)
data = r.json()
print(data['data']['reply'])`,
  },
];
</script>

<template>
  <div class="container">
    <header class="page-header">
      <span class="header-badge">AI Relay API</span>
      <h1>AI 转发</h1>
      <p>
        统一对话接口，支持 Cloudflare Workers AI 与任意 OpenAI 兼容上游。<br>
        <span style="color: var(--accent2);">流式输出、密钥隔离，前端无需接触上游 API Key</span>
      </p>
    </header>

    <div class="ai-layout">
      <div class="panel chat-panel">
        <div class="chat-head">
          <span class="chat-title">
            AI 对话
            <span class="mode-badge">{{ loadingModels ? '检测中' : modeLabel }}</span>
          </span>
          <button class="btn btn-sm btn-secondary" type="button" @click="clearChat">清空</button>
        </div>

        <div ref="messagesEl" class="chat-messages">
          <div v-if="!messages.length" class="chat-welcome">
            <div class="welcome-icon">AI</div>
            <p>
              输入问题开始对话。下方模型与参数可在右侧调整。<br>
              当前模式：{{ modeLabel }}
            </p>
            <div class="chat-suggestions">
              <button
                v-for="item in suggestions"
                :key="item"
                class="suggestion-chip"
                type="button"
                @click="useSuggestion(item)"
              >
                {{ item }}
              </button>
            </div>
          </div>

          <div v-for="(msg, index) in messages" :key="index" class="msg" :class="msg.role">
            <div class="msg-avatar">{{ msg.role === 'user' ? '你' : 'AI' }}</div>
            <div class="msg-bubble">
              <div class="msg-role">{{ msg.role === 'user' ? 'You' : 'Assistant' }}</div>
              <span>{{ msg.content }}</span><span v-if="msg.pending" class="typing-cursor">▍</span>
            </div>
          </div>
        </div>

        <div v-if="error" class="ai-error" style="padding: 0 1rem 0.5rem;">{{ error }}</div>

        <div class="chat-input-row">
          <textarea
            v-model="input"
            class="form-input"
            placeholder="输入消息，Enter 发送，Shift + Enter 换行"
            @keydown.enter="onEnter"
          ></textarea>
          <button v-if="streaming" class="btn btn-warning chat-send" type="button" @click="stop">停止</button>
          <button v-else class="btn chat-send" type="button" :disabled="!canSend" @click="send">发送</button>
        </div>
      </div>

      <div class="panel chat-settings">
        <h2 class="panel-title">参数设置</h2>

        <div class="form-group">
          <label class="form-label">模型</label>
          <input v-model="model" class="form-input" list="ai-model-list" placeholder="模型 ID" />
          <datalist id="ai-model-list">
            <option v-for="item in models" :key="item.id" :value="item.id">{{ item.name }}</option>
          </datalist>
          <div class="settings-hint">默认：{{ defaultModel || '未配置' }}</div>
        </div>

        <div class="form-group">
          <label class="form-label">系统提示词</label>
          <textarea v-model="systemPrompt" class="form-input" style="min-height: 80px;"></textarea>
        </div>

        <div class="form-row">
          <div class="form-group">
            <label class="form-label">Temperature：{{ Number(temperature).toFixed(1) }}</label>
            <input v-model.number="temperature" type="range" min="0" max="2" step="0.1" style="width: 100%;" />
          </div>
          <div class="form-group">
            <label class="form-label">最大 tokens</label>
            <input v-model.number="maxTokens" type="number" class="form-input" min="1" max="2048" />
          </div>
        </div>

        <div class="form-group">
          <label class="form-label">访问密钥（可选）</label>
          <input
            v-model="accessToken"
            type="password"
            class="form-input"
            placeholder="服务端启用 AI_ACCESS_TOKEN 时填写"
            @change="persistToken"
          />
          <div class="settings-hint">
            密钥仅保存在浏览器 localStorage，通过 <code>Authorization: Bearer</code> 发送。
          </div>
        </div>

        <button class="btn btn-secondary" style="width: 100%;" type="button" :disabled="loadingModels" @click="loadModels">
          刷新模型列表
        </button>

        <div class="notice" style="margin-bottom: 0;">
          <div class="notice-title">服务端配置</div>
          <p style="color: var(--muted); font-size: 0.78rem; line-height: 1.8;">
            默认使用 Workers AI 绑定。若要转发到 OpenAI / DeepSeek 等上游，可在
            <router-link to="/admin" style="color: var(--accent);">后台 → AI 通道</router-link>
            添加多个通道，系统会轮询并在每 15 分钟自动测活。
          </p>
        </div>
      </div>
    </div>

    <CodeExamples :tabs="codeTabs" tip="提示：统一接口返回 <code>data.reply</code>，流式为 <code>data: {&quot;delta&quot;:&quot;...&quot;}</code>；OpenAI 兼容接口可直接替换 baseURL 使用。" />
  </div>
</template>

<style scoped>
.chat-suggestions {
  display: flex;
  flex-wrap: wrap;
  gap: 0.45rem;
  justify-content: center;
  margin-top: 1rem;
}

.suggestion-chip {
  background: var(--bg);
  border: 1px solid var(--rule);
  border-radius: 999px;
  padding: 0.35rem 0.75rem;
  color: var(--muted);
  font-size: 0.76rem;
  font-family: inherit;
  cursor: pointer;
  transition: all 0.2s;
}

.suggestion-chip:hover {
  border-color: var(--accent);
  color: var(--ink);
}

.typing-cursor {
  display: inline-block;
  margin-left: 1px;
  color: var(--accent);
  animation: blink 1s steps(2, start) infinite;
}

@keyframes blink {
  to {
    visibility: hidden;
  }
}

.welcome-icon {
  width: 52px;
  height: 52px;
  margin: 0 auto 0.75rem;
  display: grid;
  place-items: center;
  border-radius: 14px;
  background: linear-gradient(135deg, var(--accent), var(--accent2));
  color: #fff;
  font-weight: 800;
  font-size: 1rem;
}
</style>
