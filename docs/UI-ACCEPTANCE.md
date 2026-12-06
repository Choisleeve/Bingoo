# CoBorder UI 验收

本地预览使用 当前 UI 的 Next.js 生产构建和一个独立的本地 PGlite 数据目录。浏览器内的现有 4317 会话与 4335 预览分开。正式部署、接口实现、协作权限、数据模型和数据库迁移均沿用原版本。

- [打开本地验收实例](http://localhost:4335/)
- [双账户本地演示凭据](../.coborder/demo-e90ffb57e0.json)。登录后在空间选择器中选择「港深联合品牌推广」。
- [桌面截图总览](../.coborder/ui-replica-review/desktop-overview.jpg) · [手机截图总览](../.coborder/ui-replica-review/phone-overview.jpg)
- [繁体 768px 平板截图总览](../.coborder/ui-replica-review/tablet-overview.jpg) · [英文 1024px 截图总览](../.coborder/ui-replica-review/compact-overview.jpg)

## 设计稿对照

- [设计稿与实际工作区并排](../.coborder/ui-replica-review/calendar-comparison.jpg)。左侧为原设计，右侧为本地预览中打开 AI 助手时的界面。
- 周历、导航和助手直接采用设计包的港湾插画。页面使用当前账户、实际状态与演示空间记录，模板中的人物、附件和示例数值未写入系统。

## 页面截图

| 页面 | 桌面 1440px | 手机 390px |
| --- | --- | --- |
| 登录 | [桌面](../.coborder/ui-replica-review/1440-01-login.png) | [手机](../.coborder/ui-replica-review/390-01-login.png) |
| 日历 | [桌面](../.coborder/ui-replica-review/1440-02-calendar.png) | [手机](../.coborder/ui-replica-review/390-02-calendar.png) |
| 协同助手 | [桌面](../.coborder/ui-replica-review/1440-03-assistant.png) | [手机](../.coborder/ui-replica-review/390-03-assistant.png) |
| 项目与双城进度 | [桌面](../.coborder/ui-replica-review/1440-04-projects.png) | [手机](../.coborder/ui-replica-review/390-04-projects.png) |
| 日程详情 | [桌面](../.coborder/ui-replica-review/1440-13-event.png) | [手机](../.coborder/ui-replica-review/390-13-event.png) |
| 跨城交接 | [桌面](../.coborder/ui-replica-review/1440-05-handover.png) | [手机](../.coborder/ui-replica-review/390-05-handover.png) |
| 排期沙盘 | [桌面](../.coborder/ui-replica-review/1440-06-sandbox.png) | [手机](../.coborder/ui-replica-review/390-06-sandbox.png) |
| 行动收件箱 | [桌面](../.coborder/ui-replica-review/1440-07-actions.png) | [手机](../.coborder/ui-replica-review/390-07-actions.png) |
| 主动跟进 | [桌面](../.coborder/ui-replica-review/1440-14-followup.png) | [手机](../.coborder/ui-replica-review/390-14-followup.png) |
| 工作汇报导入 | [桌面](../.coborder/ui-replica-review/1440-08-report.png) | [手机](../.coborder/ui-replica-review/390-08-report.png) · [提取证据](../.coborder/ui-replica-review/390-12-report-evidence.png) |
| 经验库 | [桌面](../.coborder/ui-replica-review/1440-09-memory.png) | [手机](../.coborder/ui-replica-review/390-09-memory.png) |
| 协同空间 | [桌面](../.coborder/ui-replica-review/1440-10-workspace.png) | [手机](../.coborder/ui-replica-review/390-10-workspace.png) |
| 偏好和安装 | [桌面](../.coborder/ui-replica-review/1440-11-settings.png) | [手机](../.coborder/ui-replica-review/390-11-settings.png) |

## 功能回归

| 检查 | 结果 |
| --- | --- |
| 构建与单元测试 | 生产构建、ESLint、TypeScript 和 12 项测试通过。新增用例覆盖 UTC+8 跨日事件与重叠时段显示。 |
| 业务回归 | 原 API 集成通过，包括双账户与空间隔离、权限和隐私、候选失效、分批方案、编辑后多人审批、交接状态、无解协商、主动跟进、角色简报、经验复用和来宾提交与撤销。 |
| 桌面与手机交互 | 通过注册、虚构空间、键盘打开锁定日程和关闭后焦点恢复、候选审批与同步、新建日程、三语切换、刘看山助手启闭。现有浏览器测试的个人设置入口更新为重构后的「协同空间」，覆盖保持一致。 |
| 双账号和定时任务 | Chrome 和 iPhone WebKit 独立会话验证前台轮询同步、Cron 授权及提醒去重、成员反馈、通知隐私、匿名提交和撤销。 |
| 汇报导入 | 真实知乎对混合语言文本提取任务、成员、交接和原文证据。界面确认同意前按钮禁用，提取后任务数保持原值，编辑时出现显式确认。另一次真实 API 回归确认后生成 2 条任务、1 条交接，并返回 5 条知乎社区来源。 |
| 三语与响应式 | 三套词库各 423 个键，一致性检查和组件字面量翻译键检查通过。实际截图覆盖 390、768、1024 和 1440px。Chromium 和 WebKit 在简体、繁体、英语组合中验证主要路由、登录错误、空状态、来宾链接和横向尺寸。 |
| PWA | 浏览器安装资格、Manifest、Service Worker 及 Chromium 离线回退通过。 |

## 待验收

PM 视觉验收待确认。iOS 和 Android 真机安装、系统推送以及公网环境验证承接第三阶段记录。知乎 OAuth 在本地保持安全关闭。正式环境未部署。
