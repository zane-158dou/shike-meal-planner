# Developer Console P0：开发前基线

实际起点 `5dda1b194d092561e81aaf1751d189f9711fb1ae`（main，已合并马来西亚采购 PR #21）。独立分支 `feat/developer-console-p0`。审计时开放 PR 为零，没有跟踪的 AGENTS.md。最后迁移 `0012_procurement_premises.sql`。本批只处理授权、开发者 AI 池、Plus 测试能力及面向当前账号的额度提示，不开放运营后台、沙盒、统计查询或全局开关管理 API。

## 修改前实际执行

Windows / Node 24.19.0，现有 npm 锁文件。依次运行 `npm run install:ci`、`npm test`（179/179，0 跳过）、`npm run typecheck`、`npm run lint`、`npm run build`、`npx --no-install drizzle-kit check`，退出码均为 0。npm 有安装脚本提示，vinext 有路由静态分类提示；不是测试失败。生产凭据和远程 D1 未参与。

## 权限与数据流

- Supabase OTP 验证身份后，食刻在 `auth_accounts` 中记录稳定内部 ID，并自行签发会话。`lib/auth-session.ts` 读取会话时联查账号；`lib/cloud-boundary.ts` 检查当前账号与客户端期望账号，不能以请求体身份代替。账号表已有 `user/admin` 和 `free/plus` 约束。
- `lib/entitlements.ts` 中的商业套餐由有效订阅与旧会员字段解析；会员 GET 只读当前账号。七天优化另有后端准入、并发账本、报告证明和确认写入；只改前端 badge 或伪造 `membership=plus` 不能正确实现测试授权。
- 托管 `POST /api/plan` 处理生成与换菜，是真实 `reserveSharedCall/settleSharedCall` 调用入口。原账本按 UTC+8 日/月，120 秒租约，原子插入后才发送供应商请求。原有全站每日限制、单计划 4 次、Free 3/10/1 与 Plus 20/100/3。失败可能已产生上游成本；预留成本不是账单，缺 usage 不是零。
- `lib/account-data-store.ts` 的账号清除会排队处理供应商身份、匿名化 AI 记录及级联删除账号数据；授权级联、审计保留和最后一个管理员的删除需要专门验证。
- 支付订单、事件、商业订阅以及 `weekly_compute_usage` 均已有独立表；开发测试权益不写入上述商业记录。地图 `map_api_usage` 有独立配额和计价，PriceCatcher 本地名录不算付费地图调用；这些不在本批重构。
- Workers + D1（`DB`）+ Drizzle，前端为 Vinext/React；CI 既有构建及访客采购浏览器冒烟。保留 `.openai/hosting.json` 项目身份及绑定。

## 需要验证的风险

授权到期、撤销与并发预留必须以数据库决策时刻为准；权限写入与审计不可拆成两个独立提交；重复请求、未知用量、过期租约、预算或 D1 不可用不能放大付费流量。测试需分别覆盖 Developer-only、Admin-only 与二者兼有。回滚前必须暂停托管 AI 或确认旧 Worker 对历史双池记录的计数可接受。
