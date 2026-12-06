# Bingoo 1.0 Web

Bingoo 是面向港深协调负责人的响应式协作日历。日历、任务和独立交接共享同一数据模型。知乎负责提取汇报和查询知识，工时判断和排期执行由应用服务端完成。

## 本地运行

需要 Node.js 22 或 24。当前项目已在 Node.js 24 上验证。

```sh
npm ci
npm run dev -- --hostname 127.0.0.1 --port 4317
```

打开 [本地预览](http://127.0.0.1:4317)，注册账户后可直接使用个人日历，也可创建虚构演示项目。首次请求会初始化本地 PostgreSQL（PGlite），数据保存在忽略目录 `.coborder/postgres`。关闭其他同时访问同一本地数据目录的进程后，再运行需要直连本地数据库的命令。

创建两个专用演示账号和共享的虚构项目：

```sh
COBOARDER_ENABLE_DEMO_SEED=1 node scripts/seed-demo.mjs
```

命令把账号写入权限为 0600 的 `.coborder/demo-*.json`，终端仅显示路径。负责人在「我的」可重置演示项目。重置后应重新邀请协作者。

## 体验路径

1. 创建演示项目，在日历查看港深安排和审核工时提示。
2. 在「项目」打开物料交接，计算候选排期，查看前后差异和所需工时。双账户示例中，涉及该成员的方案先由成员确认，再由负责人应用。
3. 在任务详情生成外部进度链接，用未登录浏览器提交。负责人和成员可查看最新进度。
4. 在「收件箱」导入报告及确认草案，或从助手检索知乎社区和公共知识。实际发送前需确认授权。
5. 在「我的」维护工作规则、经验和通知偏好，切换简体中文、香港繁体中文和英语。

## 公网部署

正式部署配置、托管方案和 PM 操作见 [第二阶段部署手册](docs/DEPLOYMENT.md)。

- 使用可运行 Next.js Node 服务的平台，并为部署配置 Node.js 22 或 24。可按 [Dockerfile](Dockerfile) 构建，或使用 `npm ci && npm run build` 后运行 `npm run start`。生产入口需要稳定的 HTTPS 域名。
- 将 [.env.example](.env.example) 中的变量设置为服务端运行环境。应用用 `DATABASE_URL` 连接托管 PostgreSQL。Supabase 可提供 PostgreSQL 连接串，使用允许连接环境到达的地址与 TLS，首次启动会创建 `coborder` schema。应用通过服务端 API 管理账号和授权；前端不连接 Supabase 数据 API。
- 设置 `APP_ORIGIN` 为完整 HTTPS origin，无路径和尾斜杠。验证 `GET /api/health` 返回 `database: postgres`，再从香港、深圳分别访问实际地址测试。
- 配置平台定时任务，每 5 分钟 GET `/api/cron`，以 `Authorization: Bearer …` 传递 `CRON_SECRET`。独立调度器可运行 `node scripts/cron.mjs`，所需环境变量为 `APP_ORIGIN` 和 `CRON_SECRET`。限制日志记录来宾 URL 中的令牌。
- 为 Web Push 配置同一对 VAPID 公私钥以及真实联系人 URI。开发环境用的本地密钥与公开部署分开。目标设备主动授权后验证订阅、发送和点击通知；iOS/iPadOS 还需在受支持浏览器上添加到主屏幕。
- 知乎 OAuth 回调登记为 `https://你的域名/api/oauth/callback`。在赛事页面取得 App ID 和 App Key，使用平台支持的安全回调，实测返回 `state` 后才配置 `ZHIHU_OAUTH_STATE_VERIFIED=true`。未开启时可使用邮件及密码账户。
- AiWorks 源码部署校验不允许本项目所需的自定义服务端环境变量和持久化依赖。赛事入口如允许站外作品链接，提交已验证的独立 HTTPS 部署地址。

## 验证

```sh
npm run lint
npm run typecheck
npm test
npm run build
npm run integration
node scripts/browser-check.mjs
```

后两项依赖正在运行的应用。设置 `COBOARDER_TEST_URL` 可指定测试域名。测试会创建虚构数据和独立账号。在可支配额度下运行 `npm run probe:zhihu` 和 `node scripts/ai-integration.mjs` 验证真实知乎调用。详见 [测试与已知问题](docs/TESTING.md) 和 [开发进展](DEVELOPMENT_STATUS.md)。
