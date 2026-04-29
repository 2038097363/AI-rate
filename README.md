# 论文原创表达工作台

这是一个本地可运行的 MVP：用户可以注册登录，保存自己的模型 API Key，粘贴论文内容，进行 AI 风格风险分析，并生成学术表达优化版本。

> 产品定位建议：帮助提升原创表达、论证质量和文本自然度，不承诺规避任何 AI 检测器。

## 已完成的功能

- 注册、登录、退出登录
- 密码使用 `bcryptjs` 哈希保存
- 用户 API Key 使用 `AES-256-GCM` 加密保存
- 支持 OpenAI、Claude、阿里百炼、MiniMax、DeepSeek
- 厂商接口地址内置默认值，用户只需要填 API Key
- 每个厂商提供预设模型下拉选择，不需要手动输入模型名
- 支持粘贴论文正文
- 支持导入 PDF、DOCX、DOC、TXT、Markdown 文件
- 长文本优化会自动分段处理并合并，减少输出被截断的概率
- 优化方向提供更多预设，并支持用户输入自定义优化要求
- 新增 `/chat` 聊天助手，复用用户已保存的厂商 API Key
- 检查、优化、聊天都会记录 token 消耗，并在主页面显示总量和最近记录
- 论文原文、分析任务、优化版本会按用户保存
- 历史记录可以重新载入
- 本地 SQLite 数据库，后续可换 PostgreSQL

## 本地运行

如果已经安装依赖并初始化数据库，可以直接运行：

```bash
npm.cmd run dev -- --port 3000
```

浏览器打开：

```text
http://localhost:3000
```

如果换了一台机器或重新拉项目，先执行：

```bash
npm.cmd install
npm.cmd run db:init
npm.cmd run dev -- --port 3000
```

PowerShell 如果拦截 `npm`，请使用 `npm.cmd`。

## 环境变量

本地使用 `.env`：

```env
DATABASE_URL="file:./dev.db"
AUTH_SECRET="replace-with-a-long-random-session-secret"
ENCRYPTION_KEY="base64-encoded-32-byte-key"
```

正式部署时一定要替换：

- `AUTH_SECRET`：长随机字符串
- `ENCRYPTION_KEY`：32 字节密钥的 base64 字符串
- `DATABASE_URL`：建议换成 PostgreSQL 连接串

如果某个厂商在当前网络下无法访问，或者你需要走代理/国际站/国内站，可以在 `.env` 里覆盖默认接口地址：

```env
OPENAI_BASE_URL="https://api.openai.com/v1"
ANTHROPIC_BASE_URL="https://api.anthropic.com/v1"
DASHSCOPE_BASE_URL="https://dashscope.aliyuncs.com/compatible-mode/v1"
MINIMAX_BASE_URL="https://api.minimaxi.com/v1"
DEEPSEEK_BASE_URL="https://api.deepseek.com"
```

修改 `.env` 后需要重启 `npm.cmd run dev -- --port 3000`。

## 数据怎么保存

数据库结构在 `prisma/schema.prisma`：

- `User`：用户账号、邮箱、密码哈希
- `UserApiKey`：用户的厂商 API Key，加密保存
- `Document`：论文标题和原文
- `AnalysisJob`：分析/优化任务记录、风险分、模型返回 JSON
- `RewriteVersion`：优化后的版本
- `ModelUsage`：每次模型调用的 token 消耗
- `ChatThread` / `ChatMessage`：聊天会话和消息

本地 SQLite 文件默认在：

```text
prisma/dev.db
```

## 厂商适配在哪里

统一模型调用层在：

```text
src/lib/providers.ts
```

目前的默认配置：

- OpenAI：`https://api.openai.com/v1`
- Claude：`https://api.anthropic.com/v1`
- 阿里百炼：`https://dashscope.aliyuncs.com/compatible-mode/v1`
- MiniMax：`https://api.minimaxi.com/v1`
- DeepSeek：`https://api.deepseek.com`

新增厂商或模型时，优先在 `PROVIDERS` 里加配置；如果不是 OpenAI 兼容格式，再新增一个调用函数。

MiniMax 需要特别注意站点和 Key 要对应：

- 中文开放平台 Key：默认使用 `https://api.minimaxi.com/v1`
- 国际站 Key：可在 `.env` 中设置 `MINIMAX_BASE_URL="https://api.minimax.io/v1"`
- 如果接口返回 `invalid api key (2049)`，通常是 Key 不属于当前站点，或者 Key 填错了
- 如果接口返回 `ECONNRESET`，通常是本机网络/代理到该域名被重置，需要换网络、调整代理规则，或部署到能访问该域名的服务器

## API 调用排查

如果页面显示“无法连接到某某接口”，通常不是论文内容问题，而是当前机器到厂商域名的网络连接失败。优先检查：

- API Key 是否属于当前选择的厂商
- 模型是否在下拉列表中
- 当前网络是否能访问厂商域名
- 是否需要配置代理或切换厂商地域端点
- 修改 `.env` 后是否重启了开发服务器

本地调试时，如果错误里出现 `ECONNRESET`、`ENOTFOUND`、`TLS`、`fetch failed`，多半是网络、DNS、代理或厂商域名访问限制；如果返回 `401`、`invalid_api_key`、`Unauthorized`，才更像是 API Key 或账号权限问题。

## 文件导入

文件解析接口：

```text
POST /api/documents/import
```

当前支持：

- `.pdf`
- `.docx`
- `.doc`
- `.txt`
- `.md`

注意：

- 单个文件上限是 15MB
- 扫描版 PDF 只有图片，没有可复制文字时，当前版本无法识别
- 正式上线到 Vercel 时，大文件上传建议改成对象存储直传

## API 路由

- `POST /api/auth/register`
- `POST /api/auth/login`
- `POST /api/auth/logout`
- `GET /api/me`
- `PUT /api/settings/api-key`
- `DELETE /api/settings/api-key?provider=OPENAI`
- `POST /api/documents/import`
- `POST /api/analyze`
- `POST /api/rewrite`
- `POST /api/chat`

所有模型请求都走服务端，浏览器不会拿到用户真实 API Key。

## 聊天助手

登录后访问：

```text
/chat
```

聊天助手会使用用户在工作台保存的 API Key。用户需要先在主页面选择厂商并保存对应 Key，然后才能在聊天页选择该厂商模型进行对话。

聊天记录会保存到数据库，最近的聊天 token 消耗也会显示在主页面的 `Token 消耗` 面板里。


## 账号和 API Key 安全

当前已经做了这些保护：

- 用户密码用 `bcryptjs` 哈希保存，不保存明文密码
- 登录态用 `httpOnly` Cookie，前端 JavaScript 读不到会话 Cookie
- 生产环境 Cookie 会启用 `secure`，只通过 HTTPS 发送
- 用户 API Key 使用 `AES-256-GCM` 加密后入库
- 前端只显示 API Key 提示，不返回明文 Key
- 模型调用只在服务端解密 API Key，浏览器拿不到真实 Key
- 管理员页不显示明文 API Key

上线时必须注意：

- `AUTH_SECRET` 必须换成长随机字符串
- `ENCRYPTION_KEY` 必须换成 32 字节密钥的 base64 字符串
- `.env` 不要提交到 GitHub
- 数据库连接串 `DATABASE_URL` 不要发给别人
- 不要在日志里打印用户 API Key 或论文全文

可以用下面命令生成一个 32 字节加密密钥：

```bash
node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"
```

也可以生成登录密钥：

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"
```

后续建议继续升级：

- 加登录失败次数限制
- 加邮箱验证
- 加密码重置
- 加 CSRF 防护或请求来源校验
- 给模型接口加用户每日调用额度
- 给论文原文加自动过期删除
## 后续升级预留

- SQLite 换 PostgreSQL
- OCR 识别扫描版 PDF
- 上传文件保存原件、解析状态和失败原因
- 长论文自动分段、合并报告
- 用户套餐、额度、支付系统
- 模型调用日志与成本统计
- 用户选择“不保存论文内容”或“定时自动删除”
- 对接对象存储保存原始文件

## 最小成本发布路线

第一阶段：小范围体验

- 网站/API：Vercel Hobby
- 数据库：Neon Free PostgreSQL
- 模型费用：用户填写自己的 API Key
- 文件：只解析文本，不保存原始上传文件
- 域名：先用 Vercel 免费域名

这一步基本可以做到 0 元启动。注意 Vercel Hobby 更适合个人和非商业试用；如果开始商业化，应该升级到合适的付费计划。

第二阶段：开始有人稳定使用

- 数据库继续用 Neon，观察存储和计算用量
- 增加用户额度限制，例如每日上传次数、单文件大小、单篇字数
- 增加数据清理策略，例如 30 天自动删除论文原文
- 开始保存模型调用日志和失败日志

第三阶段：正式产品化

- 购买域名
- Vercel 升级到 Pro 或换成可商用的部署平台
- 上传文件改为 Cloudflare R2 / 阿里 OSS 等对象存储
- 数据库迁移到付费 PostgreSQL
- 加入队列任务处理长论文、OCR、批量分析
- 加入支付、套餐和额度系统

上线前必须改：

- 把 `prisma/schema.prisma` 的数据库从 `sqlite` 改为 `postgresql`
- 设置线上 `DATABASE_URL`
- 替换 `AUTH_SECRET`
- 替换 `ENCRYPTION_KEY`
- 不要把本地 `.env` 提交或复制给别人

PDF 导入如果出现 `pdf.worker.mjs` 相关错误，确认 `next.config.ts` 里保留：

```ts
serverExternalPackages: ["pdf-parse", "pdfjs-dist", "mammoth", "word-extractor"]
```

## 验证命令

```bash
npm.cmd run lint
npm.cmd run build
npm.cmd audit --omit=dev
```

