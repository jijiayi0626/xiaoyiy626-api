# xiaoyiy626-api

基于 **Vue 3 + Vite** 的 API 文档与在线调试站，部署在 **Cloudflare Workers**（Static Assets + Worker API + KV）。

> **当前版本：0.0.0.1**
>
> 版本号从本版起重置为 `0.0.0.1`，后续预览版使用 `0.0.0.1-beta.1`、`0.0.0.1-rc.1` 这类后缀；正式版继续递增最后一位。
>
> 本版新增：**后台管理**、**自定义一言库**、**自定义图库 / 图源配置**、**OpenAI 多通道轮询与测活**，并修复 CloudMail 邮件查询页。

线上地址：<https://api.inumc.dpdns.org>
后台入口：<https://api.inumc.dpdns.org/admin>

---

## 功能模块

| 模块 | 路径 | 说明 |
|------|------|------|
| 首页 | `/` | 模块入口、API 索引、版本信息 |
| 随机一言 | `/hitokoto` | 12 分类，自定义库 + 远程混合，JSON / 纯文本 |
| AI 转发 | `/ai` | SSE 流式对话，OpenAI 兼容，多通道轮询 |
| Cloud Mail | `/cloudmail` | Token 生成、邮件查询、登录与发送 |
| Timeline 图片 | `/timeline` | 11 个内置图源 + 自定义图库 |
| 链接隐私检测 | `/link-check` | 本地识别 21+ 平台与追踪参数 |
| 后台管理 | `/admin` | 一言库、图库、AI 通道、站点设置 |

---

## 项目结构

```
xiaoyiy626-api/
├── index.html
├── vite.config.js
├── wrangler.toml
├── worker.js                  # Worker 路由入口
├── worker/
│   ├── http.js                # CORS、JSON、后台 token 签名/校验
│   ├── store.js               # KV 配置读写与默认值
│   ├── hitokoto.js            # 一言公开接口 + 后台 CRUD
│   ├── gallery.js             # 图源/自定义图库公开接口 + 后台 CRUD
│   ├── ai.js                  # AI 通道池、轮询、测活、转发
│   └── admin.js               # 登录、概览、站点设置
├── public/
│   └── cloudmail-sdk.js
├── src/
│   ├── main.js / App.vue / router.js
│   ├── components/CodeExamples.vue
│   ├── composables/useTheme.js
│   ├── data/{timeline,linkCheck}.js
│   ├── lib/{utils,version}.js
│   ├── styles/{base,components,views}.css
│   └── views/
│       ├── HomeView.vue
│       ├── HitokotoView.vue
│       ├── AiView.vue
│       ├── CloudMailView.vue
│       ├── TimelineView.vue
│       ├── LinkCheckView.vue
│       └── AdminView.vue
└── README.md
```

---

## 版本规则

```
0.0.0.1                 正式版
0.0.0.1-beta.1          Beta 预览
0.0.0.1-rc.1            RC 预览
0.0.0.2                 下一个小版本
```

版本号统一维护在三处：

- `package.json` → `version`
- `src/lib/version.js` → `APP_VERSION`
- `wrangler.toml` → `[vars] APP_VERSION`

---

## 公开 API

基地址：`https://api.inumc.dpdns.org`

### 1. 随机一言

```http
GET /api/hitokoto?c=a&c=i&source=mix&encode=json
```

| 参数 | 说明 |
|------|------|
| `c` | 分类，可重复：`a` 动画、`b` 漫画、`c` 游戏、`d` 文学、`e` 原创、`f` 网络、`g` 其他、`h` 影视、`i` 诗词、`j` 网易云、`k` 哲学、`l` 抖机灵 |
| `source` | `mix` / `custom` / `remote`，覆盖后台默认模式 |
| `encode` | `json`（默认）/ `text` / `js` |
| `callback` | `encode=js` 时的回调名 |

自定义库返回示例：

```json
{
  "id": 0,
  "uuid": "…",
  "hitokoto": "句子",
  "type": "e",
  "from": "出处",
  "from_who": "作者",
  "creator": "custom",
  "created_at": "1730000000",
  "source": "custom"
}
```

统计接口：

```http
GET /api/hitokoto/stats
```

```json
{ "code": 200, "data": { "mode": "mix", "customCount": 12, "categories": { "e": 8, "i": 4 } } }
```

- `mix`：自定义库与远程各约 50%，远程失败自动回退自定义。
- `custom`：只返回自定义库；库为空时返回 404。
- `remote`：只走 `v1.hitokoto.cn`。

### 2. 自定义图库

```http
GET /api/images/random?json=1      # 随机一张（JSON）
GET /api/images/random             # 302 跳转到图片
GET /api/images/today?json=1       # 今日一图（按日期固定）
GET /api/images/cate/v2            # 分类统计
```

返回结构与 Timeline 图片 API 一致，可直接替换图源使用。

```http
GET /api/timeline/providers
```

返回后台启用中的图源；当自定义图库有图片时，会额外返回：

```json
{ "id": "custom", "name": "自定义图库", "type": "本地" }
```

### 3. AI 转发

```http
GET  /api/ai/models
POST /api/ai/chat
POST /api/ai/chat/completions
```

`/api/ai/models` 返回运行模式：

- `pool`：使用后台配置的 OpenAI 兼容通道池
- `openai`：使用环境变量中的单通道
- `workers-ai`：使用 Workers AI 绑定
- `none`：未配置

`/api/ai/chat` 请求：

```json
{
  "messages": [{ "role": "user", "content": "你好" }],
  "model": "deepseek-chat",
  "temperature": 0.7,
  "max_tokens": 512,
  "stream": true
}
```

流式返回：

```
data: {"delta":"你"}
data: {"delta":"好"}
data: [DONE]
```

`/api/ai/chat/completions` 与 OpenAI `chat/completions` 完全兼容，可直接替换 baseURL。

#### 多通道调度

后台可添加任意数量的 OpenAI 兼容通道，每个通道包含名称、Base URL、API Key、模型与启用状态。

- **轮询（round-robin）**：每次请求按顺序切换通道。
- **故障转移（failover）**：按顺序尝试，失败自动换下一个。
- **测活**：请求 `/models`，不支持时回退用最小 `chat/completions` 探测；记录状态、延迟与错误。
- 测活失败且 30 分钟内的通道会被优先跳过。
- 通道超过 15 分钟未检测时，AI 请求会在后台异步补一次测活（KV 锁防重复）。

> 当前账号的 Workers Free Cron 配额已满，因此没有强制启用 Cron。若账号有空余 Cron，可在 `wrangler.toml` 恢复：
>
> ```toml
> [triggers]
> crons = ["*/15 * * * *"]
> ```

#### 环境变量兜底

未配置后台通道时，仍支持环境变量：

```bash
wrangler secret put AI_API_KEY      # 上游 Key
wrangler secret put AI_BASE_URL     # 如 https://api.deepseek.com/v1
wrangler secret put AI_MODEL        # 如 deepseek-chat
wrangler secret put AI_ACCESS_TOKEN # 可选：调用方需带 Bearer 访问密钥
```

优先级：**后台通道池 > AI_API_KEY > Workers AI**。

### 4. CloudMail

站点 `/cloudmail` 页面已修复并增强查询表单：

- 查询与生成 Token 使用独立 API 域名，可分别填写。
- 支持收件人、发件人、主题、类型、删除状态、每页数量与页码。
- Public Token 会保存在浏览器，重新生成后旧 Token 立即失效。
- 401 时明确提示 Token 无效，而不是显示原始报错。

CloudMail 服务端接口不变，仍为 `https://mail.inumc.dpdns.org`。

---

## 后台管理

访问 `/admin`，使用 `ADMIN_PASSWORD` 登录。登录后签发 12 小时有效的 HMAC token，保存在浏览器 localStorage。

| 标签 | 能力 |
|------|------|
| 概览 | 一言/图片/图源数量、AI 模式、通道状态 |
| 一言库 | 添加、编辑、删除、搜索、批量导入；切换混合/仅自定义/仅远程 |
| 图库 | 启用/重命名图源；添加/删除/批量导入自定义图片；控制是否公开自定义图库 |
| AI 通道 | 添加/编辑/删除通道，启用/停用，单个测活，全部测活，轮询/故障转移策略 |

### 配置后台密码

```bash
wrangler secret put ADMIN_PASSWORD
wrangler secret put ADMIN_SECRET      # 建议独立设置，用于签发登录 token
```

未设置 `ADMIN_PASSWORD` 时，后台登录接口返回 503，其他公开接口不受影响。

> 后台 API Key 存储在私有 KV 中，接口只返回掩码（如 `sk-a****1234`），不会下发到前端。

---

## KV 数据结构

绑定：`CONFIG`（KV Namespace）

| Key | 内容 |
|-----|------|
| `settings` | 一言模式、图库开关、AI 策略与默认模型 |
| `hitokoto_quotes` | 自定义一言数组 |
| `timeline_providers` | 图源启用与名称配置 |
| `custom_images` | 自定义图片数组 |
| `ai_endpoints` | OpenAI 兼容通道（含 Key） |
| `ai_status` | 通道测活结果 |
| `ai_rr` | 轮询计数 |
| `ai_health_lock` | 懒测活锁（自动过期） |

创建命名空间：

```bash
wrangler kv namespace create inumc-api-config
```

把返回的 `id` 写入 `wrangler.toml`。

---

## 本地开发

```bash
npm install
npm run dev        # http://localhost:5173
```

开发环境 `/api` 会代理到 `https://api.inumc.dpdns.org`。

```bash
npm run build
npm run preview
```

---

## 部署

```bash
# 1. 构建
npm run build

# 2. 设置密钥
wrangler secret put ADMIN_PASSWORD
wrangler secret put ADMIN_SECRET

# 3. 部署
wrangler deploy
```

`wrangler.toml` 关键配置：

```toml
name = "inumc-api"
main = "worker.js"

[assets]
directory = "./dist"
binding = "ASSETS"
not_found_handling = "single-page-application"
run_worker_first = ["/api/*"]

[ai]
binding = "AI"

[[kv_namespaces]]
binding = "CONFIG"
id = "your-kv-namespace-id"

[vars]
APP_VERSION = "0.0.0.1"
```

自定义域名 `api.inumc.dpdns.org` 已绑定到该 Worker。

---

## 版本记录

| 版本 | 说明 |
|------|------|
| **0.0.0.1** | 版本号重置；新增后台管理、自定义一言库、自定义图库/图源配置、AI 多通道轮询与测活；修复 CloudMail 查询页 |
| 0.0.6.2 | Vue 3 重写，新增随机一言与 AI 转发 |
| 0.0.6.1 | Link-Check 改为本地分析器 |
| 0.0.6.0 | 版本号统一 |
| 0.0.4.3 | 公共组件与 Workers 部署配置 |

---

## 许可

MIT License · Copyright (c) 2024-2026 xiaoyiy626
