# Developer、七天计算和运动热量：前三阶段基线

## 审计对象

源分支 `main`，提交 `d39b5be70ed001a867dde090d02d959e07b606f5`。独立工作树，不覆盖既有开发分支。合并历史中 #25 提供 Developer 授权，#26 强化会员和 AI 成本记账，#27 新增饮食洞察。本批复用这些能力，不改变订阅真值、支付、AI 费用结算或历史营养目标。

| 原始行为 | 源码依据 | 可得结论 |
|---|---|---|
| Developer 是 D1 限时或可撤销的授权 | `lib/authorization.ts`、`lib/entitlements.ts` | 有效 `developer_access` 赋予 Plus 测试权益；管理员角色、付费订阅、客户端徽标都不能代替该授权。不能据此推断某个线上账号当前有权。 |
| 托管 AI 独立池默认关闭 | `lib/ai-pool-policy.ts`、`lib/ai-usage-store.ts` | 未设置显式开关时，即使有 Developer 授权也会拒绝；不得回落到消费者池。`ai_usage` 是模型尝试、Token 及成本预留的账本。 |
| 七天优化按账号限次，没有 Developer 计算策略 | `lib/weekly-usage.ts`、`0011_weekly_compute_usage.sql` | 原子预留按滚动 1 小时 6 次、24 小时 24 次、账号并发 1、全站并发 8，30 秒租约；多种拒绝返回相同 `WEEKLY_LIMIT`，不能凭原始提示倒推某次线上拒绝的唯一原因。与 AI 开关无关。 |
| 训练安排需要活动热量 | `lib/fitness.ts`、`components/fitness-panel.tsx` | 原 session 储存逐日 `activeKcal`，旧输入还支持统一 `trainingCalories`；需在输入标准化时确定热量，沿用原日目标、周平均及安全约束，不重算历史计划。 |

## 部署核对（不涉及生产写操作）

- 合并后的上游仓库基线迁移到 `0015_weight_records.sql`。这是源代码的版本，不是生产 D1 已执行版本。
- `.openai/hosting.json` 声明 Sites 项目和逻辑 D1 绑定 `DB`。它不是运行实例的变量清单，也不能证明生产 Secrets、物理库、供应商余额或每日预算有效。
- 公开站点首页返回 HTTP 200。未发现可核对提交的响应头，GitHub Deployments 查询也没有返回部署记录。生产 Worker 版本、已执行迁移、目标账号授权、池开关及预算均未验证。
- 由具备权限的 Sites 所有者在目标项目的部署与绑定管理入口核对 Worker 版本、迁移记录、绑定目标和服务端变量。若界面不提供绑定编辑或迁移记录，依现有 `docs/developer-d1-operations.md` 通过 Sites 托管方核实；不要向本地占位 Wrangler 配置执行远程命令，也不要导出密钥。
- 发布验证分开做：先用模拟供应商和合成账号在隔离环境确认权限、成本熔断与双账本，再由所有者批准生产预算、供应商费率上界、最大 Token 预留、密钥及测试窗口。仅记录已配置/缺失及非敏感限额；本次不启用生产池、不变更生产授权或数据。

## 前三阶段本地验证结果

- 在独立源码快照上运行原 `main` 测试：207/207。最终工作树：`npm run install:ci`、`npm test`（217/217，零跳过）、`npm run typecheck`、`npm run lint`、`npm run build`、`npx --no-install drizzle-kit check` 通过。
- 本次新增 `0016`（七天资源池及索引）和 `0017`（超时原因）；先按序迁移，再发布依赖这些字段的 Worker。内存数据库验证旧账户、订阅、AI 账本、打卡、体重记录和七天收据的原字段逐项不变，外键检查通过。未改写历史迁移。
- 本地 Chrome + Worker + 临时 D1：`tests/run-developer-release.py` 与 `tests/run-account-release.py` 通过。Free 本地基础计划和 Developer 七天 HTTP 预览对同一混合周均得到 92 / 350 kcal；客户端夹带的自动估算值不影响结果。另验证实际界面模式切换、预览不保存、确认应用后购物与历史、撤权、账户隔离及打卡。
- 配置参考：`docs/developer-ai-quota.md`、`docs/weekly-compute-config.md`；双模式 API 和权威活动来源见 `docs/fitness-api.md`。七天资源池是逻辑隔离，本地结果不代表线上 Worker 容量。生产费率、预算、配置、迁移与真实账号均仍待授权核验；本批不提交 PR 或部署。
