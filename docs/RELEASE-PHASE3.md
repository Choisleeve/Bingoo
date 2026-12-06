# CoBorder 第三阶段发布记录

2026 年 12 月 4 日，北京时间。业务和视觉范围已冻结。本轮保留第二阶段的代码路径、PostgreSQL 表和迁移、API 契约与原有测试。

## 正式发布状态

- 已在本机启动 Railway CLI 浏览器授权。最后一次 `railway whoami` 仍返回未授权，托管项目、数据库、公开域名与定时服务未创建。
- 已生成 Railway Web 和 Cron 两份独立上传目录。由白名单复制发布文件。Web 采用现有 Next.js Dockerfile。Cron 采用最小 Node 容器和独立 `railway.json`，每 5 分钟退出式执行。发布目录不含 `.env`、本机数据库、测试账号和证书。
- 公网 HTTPS 地址待 Railway 分配。知乎回调将使用确切的生产 origin 加 `/api/oauth/callback`。本阶段关闭知乎 OAuth 登录与绑定。

## 本地生产构建验收

| 项目 | 实测 |
| --- | --- |
| 生产装配 | Next.js standalone 在 PostgreSQL 17.9 上运行，健康检查返回 `postgres`。在本地隔离 TLS 反向代理下，登录响应 Cookie 带 Secure、HttpOnly、SameSite=Lax。未验证邮箱账号访问空间返回 403，缺少发信配置返回 503，OAuth 入口保持关闭。 |
| 独立账号和项目 | 在隔离发布库用正常注册和邀请流程创建了协调负责人与香港审核成员。项目含虚构港深活动、任务和交接；两人身份及审核成员认领已验证。账号在 0600 本机文件中。 |
| 协同权限 | 桌面 Chrome 与手机尺寸 WebKit 用两个独立账号访问，新增任务在另一端自动出现。生产构建的扩展集成覆盖多人审批、权限隔离、私密数据和沙盘重验。独立无会话浏览器仅能读取来宾任务标题和归属，能提交指定进度，撤销后返回 404。过期通过既有自动化测试。 |
| Cron 与反馈 | 从独立进程调用鉴权 Cron 后实际创建跟进请求和站内通知，重复运行无重复请求。收件人与负责人可见范围符合预期，成员提交进度后请求进入已回复状态。 |
| 简繁英与移动端 | 三种语言各跑一轮 Chromium 和 WebKit，覆盖登录、日历、收件箱、项目、个人设置、外部进度页。检查了登录错误、项目和行动收件箱空态、来宾撤销错误、横向溢出和控制台异常。桌面、Android 尺寸及 iPhone 尺寸通过。 |
| PWA | 普通 Chrome 配置的 CDP 安装资格检查无错误。清单、活动 Service Worker、Chrome 离线页通过。Chrome 安装资格与 WebKit 仿真不等于系统主屏安装。 |
| Web Push | Chrome 通知权限已授予，安全上下文成立，真实 `PushManager.subscribe` 30 秒超时。独立 IPv4、IPv6 HTTPS 测试中，FCM 注册与发送端点均直连超时；`mtalk.google.com:5228` 可建立 TCP。故障出现在本机订阅前阶段，具体网络原因仍待在另一网络复验。增加了界面等待上限和既有站内降级。 [FCM 网络要求](https://firebase.google.com/docs/cloud-messaging/network-configuration) |

## PM 授权

1. 在已打开的 Railway 登录窗口批准 CLI 访问，使用公司或项目指定的工作区。若使用既有项目，发项目链接；若有多工作区，告知目标工作区名称。授权过期时，从项目目录运行 `.coborder/railway-cli/node_modules/.bin/railway login` 重新打开。 [Railway 登录](https://docs.railway.com/cli/login)
2. 准备发信域名、可用发信地址及两个可收信测试邮箱。Resend 中验证发信域名，给 Web 服务配发送权限 API Key 和发信地址。密钥通过 Railway Secrets 或受控凭据渠道交接。若已有其他发信服务，提供服务名称和访问授权。 [Resend 发信域名](https://resend.com/docs/dashboard/domains/introduction)
3. 待 Web 域名生成后，在指定的香港、深圳设备确认公网访问。需要 iOS 与 Android 真机完成主屏安装、通知授权、订阅、接收和点击。iOS/iPadOS 16.4 及以上需要先将应用添加到主屏幕，再在应用内点击开启通知。 [WebKit 的 Web Push 要求](https://webkit.org/blog/13878/web-push-for-web-apps-on-ios-and-ipados/)

Railway 授权完成后可先部署 HTTPS、PostgreSQL 和 Cron。邮件配置完成后，用两个真实测试邮箱注册、打开各自邮件链接，验证所有权，再创建共享演示项目。OAuth 凭证取得后单独联调。

## UI 重构接手

本轮无 CSS、版式或整体风格修改。浏览器推送注册和网络调用集中在 `components/push-client.ts`，个人设置页仅管理交互状态。后续重构可把 `components` 作为视觉入口，保持 `lib` 中的授权、排期与协同服务和 `app/api` 协议。现有浏览器套件可验证导航、三语、空态、错误与移动端行为。

## 复现

`npm run lint`、`npm run typecheck`、`npm test`、`COBOARDER_STANDALONE=1 npm run build`。在隔离库运行 `npm run integration`、`node scripts/release-browser.mjs` 与 `node --env-file=.env.local scripts/release-collaboration.mjs`。浏览器测试用 `COBOARDER_TEST_URL` 指向本机发布实例；协同测试读取 `COBOARDER_DEMO_ACCOUNTS_FILE` 和 `CRON_SECRET`。实际公网结果在部署后继续记录。
