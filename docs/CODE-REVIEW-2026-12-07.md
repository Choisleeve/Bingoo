# Bingoo 发布代码审查

本轮覆盖仓库内全部自有代码、数据库迁移、样式、三语资源及部署配置。采用全库静态检查、规则提示逐项核查、核心服务端人工审查及真实业务回归。第三方依赖采用漏洞审计。图片及视频核查用途与引用。此记录说明已执行的审查范围及发现的问题，无法保证没有潜在缺陷。

## 修复结果

- 正式首页访客入口使用同站界面访问隔离演示服务，解决 WebKit 跨站点击中断。演示请求只转发访客会话，普通登录凭据留在正式站。服务目标取自服务器配置，转发路径受限。访客数据继续保存在测试数据库。
- 协商消息、审批时间、方案生效时间、项目草案工时核查统一采用空间时钟。补充演示日期与生效日期的回归断言。
- 事项改为私密、忙碌或仅显示状态后，关联反馈与 AI 分析同步隐藏。补充隐私变更回归测试。
- 导入交接的前后任务名称必须对应草案中存在的任务，错误引用会拒绝并回滚。
- 定时跟进跳过评委及模拟成员空间，避免真实时钟向演示分支写入跟进。
- 手机欢迎页主按钮提高对比度。共同时间按钮与创建方案并排且等宽，跨项目联合排期放在下一行。
- 15 天简报检查脚本更新为当前「收起看山AI助手」按钮名。

## 全库检查结果

- TypeScript、ESLint、生产构建通过，31 项测试通过。
- 生产依赖已知漏洞为 0。
- JavaScript、TypeScript 和 JSX 全部经过 ESLint 安全规则扫描。120 条提示逐项核查，涉及动态字段、固定部署文件路径和正则表达式。动态字段来自受限类型、枚举或 schema，未发现可执行代码或查询拼接入口。正则输入有长度限制，服务端转发路径结构固定。
- 12 份样式表解析通过。三份语言包各 1033 个键且集合一致。静态翻译调用未发现缺失键。
- 核查 SVG 无脚本或外部资源，Service Worker 仅缓存静态资源与离线提示，业务接口使用私有禁止缓存响应。
- 服务端审查覆盖账号与邮箱唯一约束、会话、来源校验、OAuth 回调验证、空间权限、可见范围、邀请与受限链接、模型输出 schema、用户确认、版本检查、审批、事务、撤销、并发及外部服务失败路径。
- 核查排期引擎、跨项目容量预留、港深工时和休息日、锁定事项、依赖及通勤规则。跨项目计算采用联合容量约束，搜索范围有限，找不到可行方案时保留协商路径。
- Agent 开放式目标使用真实知乎规划及结构校验。缺失的负责人、工时和日期留给用户核对。未授权的草案不能写入正式项目。

## 线上验收

- 公网测试站三账号业务回归通过。四种 AI 填写保存成功，知乎拟标题实际返回 200。
- 五幕引导完成三轮，桌面简中 15.012 秒、手机繁中 13.311 秒、平板英语深色 9.975 秒。每轮真实审批、应用及经验保存，读取 5 条真实知乎缓存来源。耗时为自动操作时间。
- 测试站与正式站各检查登录、日历、助手、项目、排期、收件箱及设置，共 28 个桌面和手机视图。未检测到横向溢出、页面脚本错误或本次 axe WCAG A/AA 扫描违规。实际截图另行人工查看，扫描结果不覆盖所有交互状态。
- 15 天 × 3 时段简报复验通过，覆盖手机、平板、桌面、日期回看、未来信息隐藏、访客隔离及重置。
- 正式站健康检查、知乎开关和 Push 公钥配置通过。手动调用受密钥保护的定时处理接口返回 200，产生 2 条通知、1 份简报、0 次失败。后续已通过 Cloudflare 两次自然触发验收。
- 正式部署 7567a023-e9a3-460b-8e8d-7479729515ba，测试部署 7c72ea9e-1bed-479f-8ff3-668cceec53bf。
- 本机截图及原始记录位于 output/final-site-review、output/final-release、output/nova-15 与 .coborder。凭据和验收账号文件不提交 GitHub。

- 正式站五幕流程另完成三轮，桌面简中 17.231 秒、手机繁中 14.536 秒、平板英语深色 15.420 秒。均为自动操作时间，包含真实审批、应用及经验保存，5 条知乎真实缓存来源。

## 需要外部条件的验收

- Railway 创建正式 Cron 的资源限制已通过 Cloudflare 独立调度解决。北京时间 16:30、16:35 两次自然触发、后台任务恢复及晨报保存已通过验收。
- 知乎 OAuth 仍需应用 ID、密钥、正式回调登记及本人授权。公开知识搜索和生成已接通。
- 邮件验证按用户要求关闭。恢复前需要配置发件服务并验证真实收信。
- 正式 Push 服务端密钥已配置，真机送达仍待 iOS、Android 授权测试。PWA 真机安装、港深两地网络访问待实测。
- 登录邮箱当前只能保证账号唯一，邮箱所有权需邮件服务恢复后验证。

## 外部调度补充检查

deployment/cloudflare-cron/worker.ts 与配置完成审查，tests/cron-worker.test.ts 覆盖请求鉴权、HTTPS 配置、HTTP 失败与业务失败。全套现为 32 项测试，类型检查及 lint 通过。Wrangler dry-run 通过，本机处理函数调用正式站成功。PM 已完成授权并发布 Cloudflare Worker。首轮发现运行时不支持 redirect=error，改为 manual、拒绝 302 后，两次自然触发成功。验收版本为 9180f149-a822-436f-ba03-ee348344f43d。

## 文件覆盖清单

以下按文件列出本轮检查路径。静态覆盖与核心业务人工核查共同构成本轮审查，未宣称每一行均经过独立人工复审。

### app

- app/[[...route]]/page.tsx
- app/agent.css
- app/api/[...path]/route.ts
- app/approved-ui.css
- app/detail-ui.css
- app/dual-city.css
- app/feedback.css
- app/forms.css
- app/globals.css
- app/guide.css
- app/layout.tsx
- app/manifest.ts
- app/motion.css
- app/phone-ui.css
- app/sandbox-preview.css
- app/workspace.css

### components

- components/agent-briefs.tsx
- components/agent-control.tsx
- components/app.tsx
- components/assistant-jobs.ts
- components/assistant-mascot.tsx
- components/assistant.tsx
- components/calendar-plan.tsx
- components/calendar-timeline.ts
- components/calendar.tsx
- components/city-record-fields.tsx
- components/client.ts
- components/dual-city.tsx
- components/editor.tsx
- components/fill-dialog.tsx
- components/guided-experience.tsx
- components/handoff-timeline.tsx
- components/inbox.tsx
- components/insight-panel.tsx
- components/nova-experience.tsx
- components/overlap-risk.tsx
- components/portfolio.tsx
- components/product-guide.tsx
- components/profile.tsx
- components/projects.tsx
- components/push-client.ts
- components/records.tsx
- components/risk-groups.tsx
- components/sandbox-preview.tsx
- components/schedule-changes.tsx
- components/schedule-plans.tsx
- components/searchable-select.tsx
- components/time-select.tsx
- components/toast.tsx
- components/ui.tsx
- components/use-popover-dismiss.ts
- components/workspace-chrome.tsx

### lib

- lib/agent-contract.ts
- lib/agent-core.ts
- lib/agent-location.ts
- lib/agent-project-draft.ts
- lib/agent-tools.ts
- lib/auth.ts
- lib/calendar-plan.ts
- lib/city-language.ts
- lib/city-work.ts
- lib/collaboration.ts
- lib/db.ts
- lib/demo.ts
- lib/dual-city.ts
- lib/email.ts
- lib/guest-service.ts
- lib/guided-experience.ts
- lib/handoff-detail.ts
- lib/holidays.ts
- lib/i18n.ts
- lib/imports.ts
- lib/insight-demo.ts
- lib/insight.ts
- lib/links.ts
- lib/model.ts
- lib/notifications.ts
- lib/nova-days.ts
- lib/oauth.ts
- lib/open-goal.ts
- lib/plan-comparison.ts
- lib/planning.ts
- lib/portfolio-contract.ts
- lib/portfolio.ts
- lib/schedule.ts
- lib/security.ts
- lib/workspace.ts
- lib/zhihu.ts

### locales

- locales/en.json
- locales/zh-CN.json
- locales/zh-HK.json

### public

- public/bingoo-icon.svg
- public/bingoo-wordmark.svg
- public/offline.html
- public/sw.js

### scripts

- scripts/ai-integration.mjs
- scripts/browser-check.mjs
- scripts/cron.mjs
- scripts/guided-browser.mjs
- scripts/integration.ts
- scripts/migrate.ts
- scripts/nova-experience-check.mjs
- scripts/push-check.mjs
- scripts/release-browser.mjs
- scripts/release-collaboration.mjs
- scripts/seed-demo.mjs
- scripts/stage-railway.mjs
- scripts/zhihu-probe.mjs

### supabase

- supabase/migrations/001_core.sql
- supabase/migrations/002_collaboration.sql
- supabase/migrations/003_insight.sql
- supabase/migrations/004_agent_core.sql
- supabase/migrations/005_guided_experience.sql
- supabase/migrations/006_handoff_history.sql
- supabase/migrations/007_guided_timeline.sql
- supabase/migrations/008_unique_email.sql

### tests

- tests/agent-core.test.ts
- tests/calendar-timeline.test.ts
- tests/final-release.test.ts
- tests/guest-service.test.ts
- tests/push-client.test.ts
- tests/record-privacy.test.ts
- tests/rls.test.ts
- tests/schedule.test.ts
- tests/verification.test.ts

### configuration

- .dockerignore
- .env.example
- .gitignore
- .railwayignore
- Dockerfile
- eslint.config.mjs
- next.config.ts
- package-lock.json
- package.json
- postcss.config.mjs
- railway-cron.json
- railway.json
- tsconfig.json
