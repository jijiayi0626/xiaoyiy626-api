# xiaoyiy626-api

基于 **Vue 3 + Vite** 的 API 文档、在线调试与商业化 API 平台，部署在 **Cloudflare Workers**（Static Assets + Worker API + KV + Durable Objects）。

> **当前版本：0.0.0.2**
>
> 版本号从 `0.0.0.1` 起按小版本递增，预览版使用 `0.0.0.2-beta.1`、`0.0.0.2-rc.1` 这类后缀。
>
> 本版新增：**壁纸轮换商业化 API**（用户注册 / API Key / 套餐额度 / 限流 / 兑换码 / 控制台）、**精选句子详情页与页脚随机句**、**后台用户与密钥管理**，并扩展壁纸库与句子的元数据字段。

线上地址：<https://api.inumc.dpdns.org>
后台入口：<https://api.inumc.dpdns.org/admin>
控制台：<https://api.inumc.dpdns.org/console>

---

## 功能模块

| 模块 | 路径 | 说明 |
|------|------|------|
| 首页 | `/` | 模块入口、API 索引、版本信息 |
| 壁纸轮换 API | `/wallpaper` | 商业壁纸产品页：随机 / 今日 / 分类 / 配对，API Key 鉴权 |
| 价格与套餐 | `/pricing` | 免费版 / 基础版 / 专业版，额度对比与兑换码说明 |
| 开发者控制台 | `/console` | 注册登录、创建/撤销 API Key、用量、兑换套餐 |
| 随机一言 | `/hitokoto` | 12 分类，自定义库 + 远程混合，JSON / 纯文本 |
| 句子详情 | `/quote/:id` | 出处、作者、朝代、赏析、创作背景、标签与相关推荐 |
| AI 转发 | `/ai` | SSE 流式对话，OpenAI 兼容，多通道轮询 |
| Cloud Mail | `/cloudmail` | Token 生成、邮件查询、登录与发送 |
| Timeline 图片 | `/timeline` | 11 个内置图源 + 自定义图库 |
| 链接隐私检测 | `/link-check` | 本地识别 21+ 平台与追踪参数 |
| 后台管理 | `/admin` | 一言库、壁纸库、用户、API Key、兑换码、AI 通道 |

---

## 项目结构

```
xiaoyiy626-api/
├── index.html
├── vite.config.js
├── wrangler.toml
├── worker.js                  # Worker 路由入口
├── worker/
│   ├── http.js                # CORS、JSON、后台 / 用户 token 签名与校验
│   ├── store.js               # KV 配置读写、套餐、用户 / Key / 兑换码
│   ├── hitokoto.js            # 一言公开接口 + 精选句子详情 + 后台 CRUD
│   ├── gallery.js             # 图源/壁纸库公开接口 + 后台 CRUD
│   ├── wallpaper.js           # 商业化壁纸 v1 接口（API Key 鉴权）
│   ├── auth.js                # 注册登录、API Key、额度、兑换码、后台用户管理
│   ├── usage.js               # 用量与限流（Durable Object + 本地兜底）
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
│       ├── WallpaperView.vue
│       ├── PricingView.vue
│       ├── ConsoleView.vue
│       ├── QuoteDetailView.vue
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
0.0.0.2                 当前正式版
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

### 2. 精选句子与详情

```http
GET /api/quote/random?c=i&exclude=uuid1,uuid2
GET /api/quote/:id
```

`/api/quote/random` 从后台精选句子库随机返回一条，字段包含 `id`、`text`、`from`、`from_who`、
`dynasty`、`type`、`typeName`、`tags` 与 `detailUrl`。`exclude` 可用于「换一句」避免连续重复。

`/api/quote/:id` 返回完整详情：`appreciation`（赏析）、`background`（出处与创作背景）、
`related`（相关句子数组）。前端 `/quote/:id` 页面与页脚随机句均直接使用这两个接口。

句子 ID 按入库顺序生成：`q0001`、`q0002`……，响应中同时返回 `seq`（从 1 开始的序号）与
`legacy_id`（迁移前的历史 ID）。详情接口支持三种写法：`/api/quote/q0001`、`/api/quote/1`、
`/api/quote/quote-001`（旧 ID 自动兼容）。

当前线上句子库约 **1,280 条**，主要来自公版古典诗词（《唐诗三百首》《宋词三百首》《诗经》、
曹操与纳兰性德作品），通过后台批量导入，可逐条编辑、删除或继续追加。后台单次最多导入 5,000 条。

### 3. 商业化壁纸轮换 API

壁纸 v1 接口需要 API Key，鉴权方式三选一：

```http
Authorization: Bearer xy_xxxxxxxx
X-Api-Key: xy_xxxxxxxx
GET /api/v1/wallpaper/random?key=xy_xxxxxxxx
```

| 接口 | 说明 |
|------|------|
| `GET /api/v1/ping` | 验证 Key，返回套餐与本次额度 |
| `GET /api/v1/wallpaper/random` | 随机壁纸 |
| `GET /api/v1/wallpaper/today` | 每日一图（北京时间自然日固定） |
| `GET /api/v1/wallpaper/categories` | 分类及数量 |
| `GET /api/v1/wallpaper/pair` | 桌面 + 锁屏双图（尽量不重复） |

通用参数：`category`、`tag`、`orientation=landscape|portrait|square`、
`format=json|redirect`（`redirect` 直接 302 到图片）。

返回示例：

```json
{
  "code": 200,
  "data": {
    "id": "…",
    "title": "山间晨雾",
    "url": "https://…/wallpaper.jpg",
    "thumb": "https://…/thumb.jpg",
    "width": 3840,
    "height": 2160,
    "resolution": "3840x2160",
    "category": "自然",
    "tags": ["山", "雾"],
    "author": "摄影师",
    "source": "自建图库",
    "license": "已获作者授权"
  }
}
```

响应头会返回 `X-Plan`、`X-RateLimit-Limit-Day`、`X-RateLimit-Limit-Minute`、
`X-RateLimit-Remaining-Day`；超出额度返回 `429`。

> 图库只收录管理员自建图库与明确标注授权的来源，不抓取禁止商用的第三方壁纸站。
> 商业使用前请逐图确认 `license` 字段。

### 4. 账号、API Key 与额度

```http
POST /api/auth/register     { "username": "demo", "email": "", "password": "12345678" }
POST /api/auth/login        { "account": "demo", "password": "12345678" }
GET  /api/auth/me
GET  /api/account/overview
POST /api/account/keys      { "name": "我的站点" }
DELETE /api/account/keys/:id
POST /api/account/redeem    { "code": "XY-XXXX-XXXX-XXXX" }
```

- 用户密码使用 PBKDF2-SHA256 + 随机盐存储；用户会话为 7 天 HMAC token。
- API Key 只存 SHA-256 哈希，完整 Key 仅在创建时返回一次，之后只展示前缀。
- 套餐：免费版 100 次/日、5 次/分；基础版 3,000 次/日、60 次/分；专业版 20,000 次/日、240 次/分。
- 每个 Key 独立计量，使用 Durable Object 做原子计数；未绑定 `USAGE` 时退回 isolate 内存计数。
- 兑换码由后台生成，同套餐续费在原到期时间上叠加。

### 5. 自定义图库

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

前台图库页面 `/gallery` 与公开列表接口使用同一份数据：

```http
GET /api/gallery/images?category=自然&tag=雪山&q=湖&page=1&size=24
```

返回 `items`（含标题、分类、标签、作者、授权、分辨率与缩略图）、`total`、`categories` 与 `tags` 聚合，可直接用于搭建图库筛选器。图库为空且开启上游时，该接口会转发到上游节点。

### 6. AI 转发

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

### 7. CloudMail

站点 `/cloudmail` 页面已修复并增强查询表单：

- 查询与生成 Token 使用独立 API 域名，可分别填写。
- 支持收件人、发件人、主题、类型、删除状态、每页数量与页码。
- Public Token 会保存在浏览器，重新生成后旧 Token 立即失效。
- 401 时明确提示 Token 无效，而不是显示原始报错。

CloudMail 服务端接口不变，仍为 `https://mail.inumc.dpdns.org`。

---

## 后台管理

访问 `/admin`，使用 `ADMIN_PASSWORD` 登录。登录后签发 12 小时有效的 HMAC token，保存在浏览器 localStorage。

后台顶部会显示当前节点角色：主控端可以进入「上游节点」页管理多个节点，被控端会隐藏该页并在概览中显示所连接的主控地址。

| 标签 | 能力 |
|------|------|
| 概览 | 节点角色、一言/壁纸/图源/用户/Key/兑换码数量、AI 模式、通道状态、今日消耗估算 |
| 一言库 | 添加、编辑、删除、搜索、批量导入；朝代、标签、赏析、背景、相关句子 |
| 图库 | 启用/重命名图源；添加/编辑/删除/批量导入壁纸；分类、标签、作者、授权、分辨率 |
| 用户 | 搜索用户、修改套餐、启用/停用账号 |
| 密钥 | 查看所有 API Key（仅前缀）、撤销 |
| 兑换码 | 按套餐与天数批量生成、筛选、复制、删除 |
| AI 通道 | 添加/编辑/删除通道，启用/停用，单个测活，全部测活，轮询/故障转移策略 |
| 上游节点 | 仅主控端：添加多个节点、调整优先级、保存 Token / Key、查看各节点状态与今日消耗 |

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
| `hitokoto_quotes` | 精选句子数组（含赏析、背景、标签、相关句子） |
| `timeline_providers` | 图源启用与名称配置 |
| `custom_images` | 壁纸 / 图片数组（含分类、标签、作者、授权、分辨率） |
| `users` | 注册用户（密码仅存 PBKDF2 盐与哈希） |
| `api_keys` | API Key 记录（仅存 SHA-256 哈希与前缀） |
| `redeem_codes` | 兑换码（套餐、天数、使用状态） |
| `ai_endpoints` | OpenAI 兼容通道（含 Key） |
| `ai_status` | 通道测活结果 |
| `ai_rr` | 轮询计数 |
| `ai_health_lock` | 懒测活锁（自动过期） |
| `upstream_config` | 主控端的多上游节点数组（名称、地址、优先级、Token / Key、启用状态）与代理模式 |

用量计数存放在 Durable Object `UsageCounter` 中，每个 API Key 一个实例，不占用 KV 写入。

创建命名空间：

```bash
wrangler kv namespace create inumc-api-config
```

把返回的 `id` 写入 `wrangler.toml`。

---

## 缓存与额度估算

为了降低 Cloudflare KV 读次数，Worker 内部做了短 TTL 的进程内缓存：

| 数据 | 缓存时间 |
|---|---|
| `settings` | 60 秒 |
| `hitokoto_quotes` | 60 秒 |
| `custom_images` | 60 秒 |
| `users` / `api_keys` | 30 秒 |
| `upstream_config` | 30 秒 |

后台写操作会立即清除当前节点的缓存；其他边缘节点最多在 TTL 到期后看到新数据。因此后台改句子、改 Key、改上游配置后，线上最多有 30–60 秒延迟。

后台「概览 → 今日消耗估算」会按请求类型估算 Worker 请求、KV 读取和 Durable Object 请求量，并显示占免费额度的比例。该数字是估算值，实际账单以 Cloudflare 控制台为准。

一次壁纸 API 请求当前约等于：

- 1 次 Worker 请求
- 3 次 KV 读取（API Key、用户、壁纸库）
- 2 次 Durable Object 请求（Key 限流计数 + 全局统计）

一次句子 API 请求约 1 次 Worker 请求 + 1 次 KV 读取。

---

## 主控端 / 被控端与多上游节点

同一套代码用 `NODE_ROLE` 区分角色：

| 角色 | `NODE_ROLE` | 后台表现 |
|---|---|---|
| 主控端 | `master`（默认） | 管理用户、API Key、套餐与额度，可添加多个上游节点 |
| 被控端 | `edge` | 只显示「连接的主控」，隐藏上游节点页，作为纯数据源 |

被控端在 `wrangler.edge.toml` 中设置：

```toml
[vars]
NODE_ROLE = "edge"
NODE_NAME = "边缘节点"
MASTER_API_BASE = "https://api.inumc.dpdns.org"
```

主控端后台「上游节点」标签页可以保存多个节点，每个节点包含名称、地址、优先级、启用状态、备注、上游 Token 与上游 API Key：

- 请求按优先级从小到大依次尝试，任意节点成功即返回；全部失败后回退本地数据。
- 每个节点独立使用自己的 Token / Key，互不影响。
- 节点可随时启用或停用，最多 12 个。
- 右侧面板展示各节点在线状态、今日请求、KV 读取、DO 请求、句子与图片数量。

节点消耗由被控端的节点统计接口提供：

```http
GET /api/node/stats
X-Upstream-Token: <UPSTREAM_BYPASS_TOKEN>
```

主控端后台通过 `GET /api/admin/upstream/stats` 并行拉取所有节点的统计并汇总展示。节点地址来自 KV 中的 `upstream_config`，仍兼容旧的单节点结构与环境变量 `UPSTREAM_API_BASE`：

```toml
UPSTREAM_API_BASE = "https://api2.example.com"
UPSTREAM_MODE = "fallback"
```

代理范围：`/api/quote/*`、`/api/hitokoto`、`/api/images/*`、`/api/gallery/images`、`/api/v1/wallpaper/*`。壁纸请求会先在主站完成 Key 校验和额度扣减，再转发到被控端；超时、报错或返回非 2xx 时自动尝试下一个节点。

### 第二套（edge）部署

仓库附带 [`wrangler.edge.toml`](wrangler.edge.toml)，用于把同一套代码部署到第二个 Cloudflare 账号：

```bash
CLOUDFLARE_API_TOKEN="第二账号的 Token" \
CLOUDFLARE_ACCOUNT_ID="第二账号 ID" \
npx wrangler deploy -c wrangler.edge.toml
```

第二套需要单独创建 KV 命名空间，并把 `id` 写入 `wrangler.edge.toml`。部署后设置：

```bash
printf '%s' "$ADMIN_PASSWORD" | CLOUDFLARE_API_TOKEN="..." CLOUDFLARE_ACCOUNT_ID="..." npx wrangler secret put ADMIN_PASSWORD -c wrangler.edge.toml
printf '%s' "$ADMIN_SECRET" | CLOUDFLARE_API_TOKEN="..." CLOUDFLARE_ACCOUNT_ID="..." npx wrangler secret put ADMIN_SECRET -c wrangler.edge.toml
printf '%s' "$UPSTREAM_BYPASS_TOKEN" | CLOUDFLARE_API_TOKEN="..." CLOUDFLARE_ACCOUNT_ID="..." npx wrangler secret put UPSTREAM_BYPASS_TOKEN -c wrangler.edge.toml
```

当前主站已经指向 edge 节点，代理模式为「上游优先」：先请求 edge，失败后回退主站本地数据。edge 节点使用 `UPSTREAM_BYPASS_TOKEN` 接受主站的服务端转发，不再重复消耗用户 API Key 额度。

> edge 的 `workers.dev` 域名在中国大陆可能无法直接访问，但主站 Worker 到 edge 的服务端请求正常；日常管理仍通过主站后台完成。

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

# API Key 用量与限流
[[durable_objects.bindings]]
name = "USAGE"
class_name = "UsageCounter"

[[migrations]]
tag = "v1"
new_sqlite_classes = ["UsageCounter"]

[vars]
APP_VERSION = "0.0.0.2"
```

自定义域名 `api.inumc.dpdns.org` 已绑定到该 Worker。

---

## 版本记录

| 版本 | 说明 |
|------|------|
| **0.0.0.3** | 主控端/被控端角色识别、多上游节点与节点消耗汇总、壁纸图库页面与 98 张图库内容、节点删除即时保存、角色徽章与状态颜色优化 |
| 0.0.0.2 | 壁纸轮换商业化：用户注册登录、API Key、套餐额度与限流、兑换码、控制台、壁纸 v1 接口；精选句子详情页与页脚随机句；后台用户/密钥/兑换码管理与壁纸元数据 |
| 0.0.0.1 | 版本号重置；新增后台管理、自定义一言库、自定义图库/图源配置、AI 多通道轮询与测活；修复 CloudMail 查询页 |
| 0.0.6.2 | Vue 3 重写，新增随机一言与 AI 转发 |
| 0.0.6.1 | Link-Check 改为本地分析器 |
| 0.0.6.0 | 版本号统一 |
| 0.0.4.3 | 公共组件与 Workers 部署配置 |

---

## 许可

MIT License · Copyright (c) 2024-2026 xiaoyiy626
