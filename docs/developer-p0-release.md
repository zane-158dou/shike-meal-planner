# Developer P0：发布、验收与回滚

本次是阶段 1–3，不是运营后台上线。入口是现有「我的食刻 / 会员与额度」及计划生成按钮旁的当前账号信息。没有可供普通用户自助提权的 URL，不提供用户列表、全站成本数据、支付沙盒，也不自动开启任何付费服务。

- [审计与基线](developer-console-baseline.md) · [授权矩阵与本地维护命令](developer-permissions.md) · [AI 池与预算](developer-ai-quota.md) · [商业会员](membership.md) · [七天优化](weekly-optimization.md)
- [预览及生产 D1：核对目标、预览变更、双重确认及撤权](developer-d1-operations.md)。远程操作指南和离线生成器不等于生产授权；本批未访问远程数据库。
- 管理员是系统角色，Developer 是可撤销/过期的独立授权，Plus 是商业套餐。一个正常登录的 Free 账号可以只具有 Developer，也可以同时是 Admin；不要为其修改订单或创建虚构的付款记录。

## 部署前

1. 确认目标项目和 D1 绑定，记录当前 Worker 版本、配置及数据库备份/恢复点。主站项目身份不变。先在独立预览库用与生产相同的旧版本数据结构验收；不要将包含私人数据的生产副本带进仓库或 PR CI。
2. 在 `0012` 之后应用 `0013_developer_capabilities_and_ai_pools.sql`。它新增授权与审计表、给 AI 行添加池和来源；旧账号不获得授权，旧 AI 行保留原计费状态。运行 `PRAGMA foreign_key_check`，比较账号、历史、订阅、订单及 AI 账本记录数。本地：`npx --no-install wrangler d1 migrations apply DB --local --config scripts/procurement-local.json`。该本地配置是占位绑定，绝不能拿来操作生产。
3. 发布新 Worker 时保持开发池关闭。Free、付费 Plus、Admin-only、Developer-only、Admin+Developer 分别验证。管理员先正常 OTP 登录，凭受控维护流程核对本人稳定内部 ID；bootstrap 首个 Admin 与 grant-developer 必须是两笔独立、有原因、有审计的操作。没有明确的目标环境、运营权限和二次确认时不要对远程账号操作。
4. 所有者确认可接受的支出、并发、全站/分池额度和供应商费率上界后，才在目标环境显式 `AI_DEVELOPER_POOL_ENABLED=true`。用预览账号验证“消费池已满 → Developer 可以预留；总预算耗尽 → 两个池都拒绝”。未核实费率或缺少预算保护时不要用生产凭据尝试。
5. 验收以服务端请求与账本为准，不以客户端徽标代替。只读运维核对示例（UTC+8 当天）：

```sql
SELECT usage_pool, COUNT(*) AS attempts,
       SUM(CASE WHEN billing_status='charged' THEN 1 ELSE 0 END) AS charged,
       COUNT(total_tokens) AS reported_totals,
       COUNT(*) - COUNT(total_tokens) AS unknown_totals,
       SUM(total_tokens) AS known_token_subtotal
FROM ai_usage WHERE day=date('now','+8 hours') GROUP BY usage_pool;
```

`known_token_subtotal` 在全未知时是 NULL；部分已知时只是小计。预算预留不是实际扣费。最终供应商账单需要独立核对。

## 验收与回滚

- 基础：`npm run install:ci`、`npm test`、`npm run typecheck`、`npm run lint`、`npm run build`、`npx --no-install drizzle-kit check`。
- 构建后：在装有 Python Playwright 与 Chrome 的环境运行 `python tests/run-developer-release.py` 和 `python tests/run-account-release.py`，设置 `SHIKE_BROWSER_CHANNEL=chrome`。均使用临时 D1 / 测试身份；开发者专项禁止 Worker 对外发起请求。`tests/developer-plan-route.test.ts` 以真实本地 D1、真实路由和**模拟**供应商验证派发、去重、在途撤权和实际返回的 usage 字段结算。以上不证明生产 OTP、供应商余额或真实付费 API 已验收。
- 出现异常先关闭开发者池，必要时将全局硬请求上限设为 0。让已派发请求结算；撤销测试授权，核对免费、已付费账号各自恢复到实际商业权益。保留权限历史、审计和账本，不删库、不逆跑迁移。
- 回退旧 Worker 前先暂停托管 AI（旧版识别的 `AI_DAILY_REQUEST_LIMIT=0`），再恢复旧 Worker。旧版不区分双池，不能假定它的统计与新版一致。核对当期商业额度、账本、费率和保护后再由所有者决定是否恢复托管 AI。

## 本批本地验收记录

Node 24.19.0 / Windows / Chrome，干净 main 基线 179 项，完成后 `npm test` **196/196**（0 跳过）。类型、lint、生产构建、Drizzle 快照检查通过；全新 Wrangler 本地 D1 从 0000 升级至 0013，外键检查为空，另有带数据旧库升级对比。Developer 专项验证普通 Free、Developer-only、Admin-only、两者兼有及实际付费套餐撤权，覆盖七天预览、应用、购物与历史。已有账户 15 项、打卡与 weekly Fit、通用浏览器 19 项、马来西亚采购 6 项均通过。

![合成测试账号在 390px 视口的开发者额度提示](developer-p0/developer-generation-390.png)

未调用真实模型，未测试或修改远端数据库、生产 OTP、Secrets、订阅、支付或部署。测试中的供应商 usage 是受控样本，不是供应商真实账单。

## 指定内测账号上线顺序

1. 在已发布 Site 的实际绑定中核对生产 D1。Sites 数据库概览能核实绑定和表名，部署生成的本地 Wrangler 配置使用占位 UUID。通过 Sites 支持渠道或其托管方核实物理数据库 UUID、授权运维入口和备份恢复点。
2. 在合成数据的隔离库验证 `0012 → 0013`。生产所有者确认后，使用当前 Sites 的正式发布流程。平台在更新 Worker 前处理 Drizzle 迁移。发布后分开对账生产迁移和 Worker 版本。即使部署失败，也应先核查迁移结果，再决定重试或回滚。
3. 从目标用户自行完成 OTP 后的会话或受控身份系统核对唯一的内部 Account ID 及其 Supabase issuer、subject。若生产尚无 Admin，所有者先另行批准首位管理员的独立初始化。指定的内测账号保持原有角色。
4. 用只读检查取得当前状态，再按运维指南执行授权预览。所有者分别确认实际数据库、身份、操作、有效期和预算，并复核最终事务文件。首次短期授权默认 24 小时；验收后按批准的 UTC 到期时间续期。
5. 在批准的变更窗口内协调 Developer 池与授权。用户本人登录后，核对会员接口及七天优化的预览、确认、采购清单和历史；之后才用已批准的少量托管调用核对开发者账本及普通用户隔离。

故障时可先暂停新的 Developer 流量，再用授权工具撤销能力并保留审计。在途请求仍须结算。原有商业 Plus 权益由商业套餐决定。Worker 回滚前参考本页的预算和旧账本兼容说明。
