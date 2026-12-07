# Bingoo 开发交接

按 2026 年 12 月 7 日的实际状态整理。接手后先核对当前代码和 DEVELOPMENT_STATUS.md 顶部最新记录。

## 项目位置与入口

- 本机工程目录 /Volumes/Coding Travel/Coboard
- GitHub 私有仓库 https://github.com/Choisleeve/Bingoo，main 分支
- 正式站 https://bingoo-production-web-production.up.railway.app
- 正式访客入口 https://bingoo-production-web-production.up.railway.app/guest-login
- 隔离测试站 https://bingoo-web-test.up.railway.app
- Next.js 16.5、React、TypeScript、PostgreSQL、PWA
- app 为页面和 API，components 为交互界面，lib 为业务，locales 为三语，supabase/migrations 为迁移，deployment/cloudflare-cron 为外部定时触发。

## 接手顺序

1. 阅读 AGENTS.md、PRD.md、CODEX_INSTRUCTIONS.md。
2. 阅读 DEVELOPMENT_STATUS.md 顶部最新记录、docs/DEPLOYMENT.md、docs/CODE-REVIEW-2026-12-07.md。
3. 检查 git status、当前任务和实际页面。历史记录按日期理解。
4. 修改前阅读 node_modules/next/dist/docs 中对应 API 的指南。
5. 根据用户的新任务实施修改，通过适用检查后更新状态记录。

## 用户最重视的要求

- 沿用蓝紫色 Calm Productivity 和正式 Bingoo 矢量图标、字标，重视手机与桌面的实际视觉。
- 界面文案使用普通项目协调者能理解的表达，讲清具体的人、事项、时间与下一步。
- 简报统一位于看山AI助手。手机助手是无背景遮罩、可拖动、顶边稳定的底部面板。
- 评委引导采用无背景遮罩的浮块，电脑左下角呈现。
- 访客登录加载隔离的 Evelyn 演示数据，覆盖 2026 年 12 月 6 日至 20 日。
- 继续复用现有业务能力，优先解决上线问题，功能调整后检查实际浏览器截图。
- AI 草案必须经用户确认，真实业务写入核验账号、空间、角色、隐私和版本。

## 当前上线状态

- Railway production 的 Web 和 PostgreSQL 已运行，与 test 环境隔离。
- 正式站访客界面通过服务器调用隔离测试服务。普通账号和演示会话分别维护。
- 知乎公开搜索和生成已在正式站接通。知乎 OAuth 仍待应用配置和本人授权。
- 邮箱验证按用户要求暂停，一个规范化邮箱只能对应一个账号。实际邮箱所有权按真实验证记录保存。
- Cloudflare Worker bingoo-production-cron 每五分钟调用正式 /api/cron。版本 9180f149-a822-436f-ba03-ee348344f43d，公开访问和预览关闭。
- 北京时间 16:30:52 和 16:35:52 两次自然触发成功。独立正式验收任务自动恢复为 tracking，晨间简报已保存。
- 当前 32 项测试、类型检查及 lint 通过。既有构建、15 天简报、三语五幕体验与桌面手机页面验收记录见状态文档。
- iOS/Android 真机 Push、PWA 安装、港深网络及恢复邮件服务后的实际收信仍待验收。

## 本机工具与凭据

部署能力需要在新工具中实际核验权限。以下为已有本机工具路径。

- Railway CLI .coborder/railway-cli/node_modules/.bin/railway
- Cloudflare Wrangler .coborder/cloudflare-tools/node_modules/.bin/wrangler
- GitHub CLI .coborder/gh-bin/gh
- 独立发布目录通过 node scripts/stage-railway.mjs 生成，再按 docs/DEPLOYMENT.md 部署到明确环境。
- .env.local、.coborder、钥匙串和平台 Secrets 包含敏感配置。按任务需要在本机或平台受控使用，凭据不得进入聊天、源码、浏览器包或 Git。
- .coborder 和 .env.local 未提交 GitHub，换电脑时需重新核验本地配置与平台授权。

## 常用验证

- npm run dev
- npm run typecheck
- npm run lint
- npm test
- npm run build
- 公网回归使用专用虚构验收账号和隔离空间。实际记录失败、超时和外部服务限制。

接手后的第一条回复请简要说明已读到的上线状态和用户当前任务，再继续实际工作。
