# 测试记录

2026-12-04，北京时间。基准环境为本机 Chrome、Node.js 24 和可持久化的 PGlite PostgreSQL。实际知乎请求使用虚构汇报与通用交接问题。

| 命令 | 验证范围 |
|---|---|
| `npm run lint`、`npm run typecheck`、`npm run build` | 代码校验与生产构建 |
| `npm test` | 5 小时与 6 小时交接基准、已占用时间去重、港深假期和调休、未知假期、依赖环、实际地点通勤、SQL 低权限角色读写拒绝 |
| `npm run integration` | 真实注册及 Cookie、退出重登、双账号空间隔离、私密和忙碌展示、虚拟成员认领、版本冲突、锁定、工时不足、排期候选与审批、撤销、来宾幂等与撤销、跟进通知去重 |
| `node scripts/browser-check.mjs` | Chrome 桌面和 iPhone 尺寸仿真，注册、创建演示、打开排期沙盘、应用排期、切换三语、创建日程、小屏横向溢出、刘看山入口、Service Worker 和 PWA 清单 |
| `npm run probe:zhihu` | 真实额度、搜索、公共知识检索、快速直答 |
| `node scripts/ai-integration.mjs` | 混合语言原文证据、确认前未写入、确认后持久化，真实知乎协调建议带社区来源 |
| `APP_ORIGIN=http://127.0.0.1:4317 node --env-file=.env.local scripts/cron.mjs` | 实际鉴权、站内通知产生、触发推送队列 |
| `node --env-file=.env.local scripts/push-check.mjs` | 本机 Chrome 实际订阅尝试遇到权限拒绝，未完成送达验证 |

独立生产构建也通过同一套 API 集成，用隔离的本地 PostgreSQL 测试库运行。演示录屏见 [CoBorder-Demo.webm](CoBorder-Demo.webm)。

真实外部验收仍包含知乎 OAuth 公网回调、Supabase 连接及港深两地访问、Web Push 真机、浏览器安装，以及定时任务在目标托管环境中的连续触发。浏览器仿真用于布局与交互验证。
