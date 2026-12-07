# CoBorder 正式部署

## 当前状态

正式 Web 与独立 PostgreSQL 已在 Railway production 运行，测试站使用独立服务和数据库。正式定时入口可通过服务器密钥调用。创建正式 Cron 时，平台返回免费资源配额已满。2026 年 12 月 7 日已将独立调度部署到 Cloudflare，Worker 名为 bingoo-production-cron，每五分钟调用正式接口。

可选择升级当前 Railway 工作区，或将每五分钟的触发任务部署至 Cloudflare Workers。两种方式均调用同一个正式接口，业务数据由现有正式后端处理。

## Railway 升级操作

1. 登录 Railway，左上角切换到拥有 Bingoo 项目的工作区。当前项目名为 Bingoo-Testing，内部包含 production 和 test 环境。
2. 打开 [Plans](https://railway.com/workspace/plans)，选择 Hobby，核对价格并填写支付方式，完成升级。官方当前价格为每月 5 美元，包含 5 美元资源用量，超出后按实际用量收费。
3. 打开工作区 Usage，查看当前用量。可设置邮件提醒。Hard limit 达到后会停掉工作负载，设置时应考虑正式 Web、数据库及测试服务的总用量。
4. 升级后告知部署人员。现有 CLI 权限可继续使用，由部署人员创建 bingoo-production-cron，写入正式 APP_ORIGIN 和 CRON_SECRET，部署既有 Cron 目录并观察至少两次自然触发。

升级付款由工作区所有者确认。 [官方计划](https://docs.railway.com/pricing/plans) · [费用控制](https://docs.railway.com/pricing/cost-control)

## Cloudflare 独立调度

适用于将定时触发放到其他平台。当前配置每五分钟执行一次，约每天 288 次。Free 计划的资源限制以账户实际状态为准。外部触发仍消耗 Railway 上后端处理的资源。 [官方限制](https://developers.cloudflare.com/workers/platform/limits/) · [定时触发](https://developers.cloudflare.com/workers/configuration/cron-triggers/)

PM 只需注册并登录 Cloudflare，完成部署用的浏览器授权。部署人执行后续步骤。

1. 使用 Wrangler 浏览器授权登录目标 Cloudflare 账号，确认使用 Workers Free。
2. 使用仓库内 deployment/cloudflare-cron/wrangler.jsonc。APP_ORIGIN 已指定正式站，Worker 的公开访问和预览地址均关闭。
3. 从 Railway 安全读取正式 CRON_SECRET，通过 Wrangler secret put CRON_SECRET 的标准输入写入 Cloudflare Secret。凭据不进入源码、日志或聊天。
4. 执行 wrangler deploy --config deployment/cloudflare-cron/wrangler.jsonc。
5. Cron 配置传播可能需要最多十五分钟。查看 Worker 日志，验证至少两次自然触发、正式后端成功响应和零失败。只在此后记录自动调度验收通过。
6. 使用其中一个正式调度来源。若迁回 Railway，先将 Cloudflare crons 设为空并部署，再启用 Railway Cron。

本地已安装的 CLI 位于 .coborder/cloudflare-tools/node_modules/.bin/wrangler。Worker 构建不依赖前端部署，无需迁移正式数据库。Cloudflare 浏览器授权已完成，Worker 版本 9180f149-a822-436f-ba03-ee348344f43d 已发布。首次初始化创建账号子域 bingoo-scheduler-f92c76d7.workers.dev，Worker 的公开访问及预览保持关闭。正式 Secret 已通过临时受限文件部署并删除本机临时文件。北京时间 16:30:52、16:35:52 两次自然触发均成功，后台任务恢复和晨报生成已验收。详细结果见 DEVELOPMENT_STATUS.md。 [Wrangler 配置](https://developers.cloudflare.com/workers/wrangler/configuration/)

## PM 操作清单

1. Railway 项目与部署权限已配置，按上文选择正式调度平台。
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
- 部署前确认是否只使用全新正式库。若 PM 要搬迁既有真实数据，先备份并确认数据和账号范围。开发库包含测试账号与试验数据。迁移真实数据前核对来源与目标环境。
- schema 迁移在启动首次就绪检查时以事务执行。已有 001 版自动记录基线并加上 002，跨实例用数据库锁串行。新库应用全部迁移。托管 PostgreSQL 账号需可创建 `coborder` schema；直连或支持事务的连接池均可，TLS 与连接策略以平台为准。发布前备份，回滚 Web 构建时保留增量 schema，数据库恢复通过备份在受控维护窗口实施。
- `GET /api/health` 需响应 200 且 `database=postgres`。不可用时返回 503。确认控制台至少两个 Cron 执行成功、站内记录去重以及推送状态。核查生产反向代理日志对来宾令牌 URL 的处理。
- HTTPS 默认要求先验证邮箱。正式站当前设置 `COBOARDER_REQUIRE_EMAIL=0` 暂停验证，邮箱唯一性仍由数据库约束。发信服务就绪后移除该变量并重新部署，尚未验证的账号会进入邮箱验证页。由两位测试者验证各自邮箱，互相邀请，用不同设备和网络完成同步、重登、越权、来宾有效期与撤销验证。验收结果记录在 [第二阶段验收报告](P0-ACCEPTANCE-PHASE2.md)。

平台能力来自官方文档。 [PostgreSQL 服务](https://docs.railway.com/databases/postgresql) · [就绪检查](https://docs.railway.com/deployments/healthchecks) · [CLI 源码上传](https://docs.railway.com/cli/up)
