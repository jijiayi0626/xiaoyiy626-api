# xiaoyiy626-api

基于 **Vue 3 + Vite** 的 API 文档与在线调试站，部署在 **Cloudflare Workers**（Static Assets + Worker API）。

> **当前版本：beta 0.0.6.2** — 使用 Vue 3 重写前端，新增 **随机一言 API** 与 **AI 转发 API**，并将原有 CloudMail、Timeline、Link-Check 三个模块完整迁移为 Vue 页面。版本号按小版本递增，无破坏性变更。
>
> 历史版本：beta 0.0.6.1 — Link-Check 改为本地分析器；beta 0.0.6.0 — 版本号统一；beta 0.0.4.3 — 提取公共组件并接入 Cloudflare Workers。

线上地址：<https://api.inumc.dpdns.org>

---

## 功能模块

| 模块 | 路径 | 说明 |
|------|------|------|
| 首页 | `/` | API 索引、模块入口、线上状态 |
| 随机一言 | `/hitokoto` | 12 分类组合，JSON / 纯文本，转发 `v1.hitokoto.cn` |
| AI 转发 | `/ai` | SSE 流式对话，支持 Workers AI 与 OpenAI 兼容上游 |
| Cloud Mail | `/cloudmail` | Public Token、邮件查询、登录、发送邮件 |
| Timeline 图片 | `/timeline` | 11 个图源，随机一图 / 今日一图 / 分类数据 |
| 链接隐私检测 | `/link-check` | 本地识别 21+ 平台、追踪参数风险、清洁链接 |

所有页面共享深色 / 浅色主题，移动端自适应。

---

## 技术栈

| 层 | 技术 |
|----|------|
| 前端 | Vue 3（Composition API）、Vue Router 4、Vite 8 |
| 后端 | Cloudflare Workers（ES Module） |
| 静态资源 | Cloudflare Workers Static Assets（SPA 回退） |
| 可选 AI | Cloudflare Workers AI 绑定 / 任意 OpenAI 兼容 API |

---

## 项目结构

```
xiaoyiy626-api/
├── index.html                 # Vite 入口
├── vite.config.js             # 构建配置（开发环境 /api 代理到线上）
├── worker.js                  # Worker 入口：/api/* + SPA 静态资源
├── wrangler.toml              # Workers / Assets / AI 绑定配置
├── public/
│   └── cloudmail-sdk.js       # 浏览器端 CloudMail SDK（可直接引用）
├── src/
│   ├── main.js                # 应用入口与全局样式
│   ├── App.vue                # 站点外壳（导航、主题、页脚）
│   ├── router.js              # 前端路由
│   ├── components/
│   │   └── CodeExamples.vue   # 多语言代码示例 + 点击复制
│   ├── composables/
│   │   └── useTheme.js        # 深色 / 浅色主题
│   ├── data/
│   │   ├── timeline.js        # 图源列表
│   │   └── linkCheck.js       # 平台规则与追踪参数规则
│   ├── lib/
│   │   ├── utils.js           # 剪贴板等工具
│   │   └── version.js         # 版本号与站点常量
│   ├── styles/
│   │   ├── base.css           # CSS 变量、表单、按钮、表格
│   │   ├── components.css     # 导航、面板、代码示例
│   │   └── views.css          # 各功能页样式
│   └── views/
│       ├── HomeView.vue
│       ├── HitokotoView.vue
│       ├── AiView.vue
│       ├── CloudMailView.vue
│       ├── TimelineView.vue
│       └── LinkCheckView.vue
└── README.md
```

---

## API 文档

API 基地址：`https://api.inumc.dpdns.org`

所有接口返回 JSON，并带有 CORS 头，可直接在浏览器或第三方站点调用。

### 1. 随机一言

```http
GET /api/hitokoto?c=a&c=d&encode=json
```

| 参数 | 说明 |
|------|------|
| `c` | 分类，可重复：`a` 动画、`b` 漫画、`c` 游戏、`d` 文学、`e` 原创、`f` 网络、`g` 其他、`h` 影视、`i` 诗词、`j` 网易云、`k` 哲学、`l` 抖机灵 |
| `encode` | `json`（默认）/ `text` / `js` |
| `charset` | 透传给上游，默认 `utf-8` |

```bash
curl "https://api.inumc.dpdns.org/api/hitokoto?encode=json"
curl "https://api.inumc.dpdns.org/api/hitokoto?c=i&encode=text"
```

返回字段：`id`、`uuid`、`hitokoto`、`type`、`from`、`from_who`、`creator`、`created_at` 等（与一言官方一致）。

### 2. AI 转发

#### 2.1 模型信息

```http
GET /api/ai/models
```

返回当前运行模式（`workers-ai` / `openai` / `none`）、默认模型与可用模型列表。

#### 2.2 统一对话接口

```http
POST /api/ai/chat
Content-Type: application/json

{
  "message": "你好",
  "model": "@cf/meta/llama-4-scout-17b-16e-instruct",
  "system": "你是一个简洁的中文助手",
  "temperature": 0.7,
  "max_tokens": 512,
  "stream": true
}
```

也可以传标准 `messages` 数组。流式返回 SSE：

```
data: {"delta":"你"}
data: {"delta":"好"}
data: [DONE]
```

非流式返回：

```json
{ "code": 200, "data": { "reply": "...", "model": "...", "mode": "workers-ai", "usage": null } }
```

#### 2.3 OpenAI 兼容接口

```http
POST /api/ai/chat/completions
```

请求与响应格式与 OpenAI `chat/completions` 一致，可直接把 baseURL 换成 `https://api.inumc.dpdns.org/api/ai` 使用。

#### 2.4 服务端配置

默认使用 Workers AI 绑定，无需额外密钥。若要转发到其他上游：

```bash
wrangler secret put AI_API_KEY     # 上游 API Key
wrangler secret put AI_BASE_URL    # 如 https://api.deepseek.com/v1
wrangler secret put AI_MODEL       # 如 deepseek-chat
wrangler secret put AI_ACCESS_TOKEN # 可选：要求调用方携带访问密钥
```

| 变量 | 说明 |
|------|------|
| `AI_API_KEY` | 设置后切换到 OpenAI 兼容模式 |
| `AI_BASE_URL` | 上游基础地址，默认 `https://api.openai.com/v1` |
| `AI_MODEL` | 默认模型 |
| `AI_ACCESS_TOKEN` | 可选。设置后 `/api/ai/*` 需携带 `Authorization: Bearer <token>` 或 `X-Api-Key` |
| `APP_VERSION` | 版本号，默认 `0.0.6.2` |

> 密钥只存在于 Worker 环境变量，不会下发到浏览器。公开部署时建议设置 `AI_ACCESS_TOKEN`，避免额度被滥用。

### 3. 版本信息

```http
GET /api/version
```

### 4. 其他模块

- **Cloud Mail**：`https://mail.inumc.dpdns.org`，接口说明与测试见站点 `/cloudmail`。
- **Timeline 图片**：`https://api.nguaduot.cn`，接口说明见 `/timeline` 与 <https://doc.timeline.ink/#/api-image>。
- **Link-Check**：纯前端本地分析，无后端接口。

---

## 本地开发

```bash
npm install
npm run dev        # http://localhost:5173
```

开发环境下 `/api` 会代理到 `https://api.inumc.dpdns.org`，可直接调试线上接口。

```bash
npm run build      # 输出 dist/
npm run preview    # 预览构建产物
```

---

## 部署到 Cloudflare Workers

项目使用 Workers Static Assets：`/api/*` 优先进入 Worker，其余请求由 `dist/` 提供，未知路径回退到 `index.html`（Vue Router history 模式）。

```bash
npm run build
npx wrangler deploy
```

`wrangler.toml` 关键配置：

```toml
name = "inumc-api"
main = "worker.js"

[assets]
directory = "./dist"
binding = "ASSETS"
html_handling = "auto-trailing-slash"
not_found_handling = "single-page-application"
run_worker_first = ["/api/*"]

[ai]
binding = "AI"

[vars]
APP_VERSION = "0.0.6.2"
```

自定义域名 `api.inumc.dpdns.org` 已绑定到该 Worker；如首次部署，可在 **Cloudflare Dashboard → Workers & Pages → inumc-api → Settings → Domains & Routes** 添加。

---

## 版本记录

| 版本 | 说明 |
|------|------|
| **0.0.6.2** | Vue 3 + Vite 重写；新增随机一言、AI 转发；迁移 CloudMail / Timeline / Link-Check |
| 0.0.6.1 | Link-Check 改为本地 JavaScript 分析器 |
| 0.0.6.0 | 版本号统一 |
| 0.0.4.3 | 提取公共组件，新增主页与 Workers 部署配置 |

---

## 许可

MIT License · Copyright (c) 2024-2026 xiaoyiy626
