# CoBorder 正式部署

## 当前状态

已准备同一 Railway 项目中的三个服务。Web 服务使用 Node 容器和 `/api/health`，数据库走私网，Cron 服务每 5 分钟调用现有鉴权入口。未收到 Railway 项目访问权限，公网域名、托管 PostgreSQL 实例和生产环境变量尚未创建。现有本地 PGlite 可继续使用。

Railway Hobby 每月最低 5 美元，超出额度按实际用量计费。首次可选择符合条件的全权限试用，试用额度和网络能力以账户页面为准。长期运行前确认费用上限。Railway 提供项目域名和自动 TLS，可推迟购买 Web 域名。Vercel Hobby 的原生 Cron 最短每日一次，5 分钟调度需引入外部调度器或升级。 [Railway 账单](https://docs.railway.com/pricing/understanding-your-bill) · [Railway HTTPS](https://docs.railway.com/networking/public-networking) · [Railway Cron](https://docs.railway.com/cron-jobs) · [Vercel Cron 限制](https://vercel.com/docs/schedules/cron-jobs/usage-and-pricing)

## PM 操作清单

1. 注册或登录 [Railway](https://railway.com)，创建一个 CoBorder 项目，提供项目标识和部署权限。可以完成本机 CLI 的浏览器登录并告知已授权。优先使用同一账户中的试用项目，有费用的方案先定预算。本机已准备 CLI，可从工程目录运行 `.coborder/railway-cli/node_modules/.bin/railway login` 并完成浏览器授权。无需为部署另开 GitHub 仓库。
2. 提供一个可管理 DNS 的发信域名，在 Resend 验证其域名并提供发信地址及发送权限 API Key。把 `RESEND_API_KEY` 写入平台 Secrets。若已连接其他邮件服务，提供其部署权限以便完成适配。准备两个可收信的独立测试邮箱。 [Resend 域名验证](https://resend.com/docs/dashboard/domains/introduction)
3. Web 域名生成后，在知乎后台登记该精确 HTTPS 回调 `/api/oauth/callback`，提供赛事 App ID、App Key，并确认官方支持原样回传 `state`。在安全回调联调通过前保持开关关闭。
4. 公网地址可用后，用香港和深圳的网络各完成一轮访问，并用受支持的 Android Chrome 与已添加到主屏幕的 iOS Safari 接受通知、接收并点击打开。测试者登录专用账号。

密钥使用部署平台 Secrets 或安全凭据渠道提供。数据库连接串、VAPID 密钥和 Cron 密钥可以由部署人生成。

## 部署操作

运行 `node scripts/stage-railway.mjs` 可生成 Web 和 Cron 两个独立的发布目录。分别从明确的 Railway 项目及环境上传至已选定服务。Web 使用部署就绪检查。Cron 目录的根配置自行声明其定时任务，无需 PM 手动切换配置文件。敏感变量用平台 Secrets 或 Railway CLI 的单键 stdin 输入，保留原有已配置密钥。 [Railway CLI 变量](https://docs.railway.com/cli/variable)

正式测试账户完成邮箱验证后，把两组凭据保存在本机受控文件，通过 `COBOARDER_DEMO_ACCOUNTS_FILE` 交给既有的 `scripts/seed-demo.mjs`。另设置正确的 HTTPS `APP_ORIGIN` 和 `COBOARDER_ENABLE_DEMO_SEED=1`。恢复既有演示空间时可提供 `COBOARDER_DEMO_WORKSPACE_ID`。

- Railway 项目添加 PostgreSQL 服务，开启适用的备份。Web 服务应用根配置 `railway.json`，从本目录上传，默认忽略 `.env*`、`.coborder` 和素材原件。生成 Railway HTTPS 域名。
- Web 变量设置 `DATABASE_URL` 为项目内 PostgreSQL 服务的私网引用，例如 `${{Postgres.DATABASE_URL}}`。设置准确的 HTTPS `APP_ORIGIN`，以及 `CRON_SECRET`、`EMAIL_FROM`、`RESEND_API_KEY`。知乎 Access Secret、OAuth 配置和 VAPID 配置详见 `.env.example`。
- Cron 使用同一源码单独部署，在服务配置中选择 `/railway-cron.json`。只配置 `APP_ORIGIN`、同一 `CRON_SECRET`。Cron 容器执行一次并退出，无需域名和数据库密码。
- 部署前确认是否只使用全新正式库。若 PM 要搬迁既有真实数据，先备份并确认数据和账号范围。开发库包含测试账号与试验数据。当前未向任何外部服务传输本地数据。
- schema 迁移在启动首次就绪检查时以事务执行。已有 001 版自动记录基线并加上 002，跨实例用数据库锁串行。新库应用全部迁移。托管 PostgreSQL 账号需可创建 `coborder` schema；直连或支持事务的连接池均可，TLS 与连接策略以平台为准。发布前备份，回滚 Web 构建时保留增量 schema，数据库恢复通过备份在受控维护窗口实施。
- `GET /api/health` 需响应 200 且 `database=postgres`。不可用时返回 503。确认控制台至少两个 Cron 执行成功、站内记录去重以及推送状态。核查生产反向代理日志对来宾令牌 URL 的处理。
- HTTPS 默认要求先验证邮箱。正式站当前设置 `COBOARDER_REQUIRE_EMAIL=0` 暂停验证，邮箱唯一性仍由数据库约束。发信服务就绪后移除该变量并重新部署，尚未验证的账号会进入邮箱验证页。由两位测试者验证各自邮箱，互相邀请，用不同设备和网络完成同步、重登、越权、来宾有效期与撤销验证。验收结果记录在 [第二阶段验收报告](P0-ACCEPTANCE-PHASE2.md)。

平台能力来自官方文档。 [PostgreSQL 服务](https://docs.railway.com/databases/postgresql) · [就绪检查](https://docs.railway.com/deployments/healthchecks) · [CLI 源码上传](https://docs.railway.com/cli/up)
