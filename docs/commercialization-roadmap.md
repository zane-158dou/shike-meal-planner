# 商业化功能与发布状态

**状态分开记录：**已实现表示有可执行代码；本地测试通过指隔离 fixture 或明确标注的公开采价验证；CI 通过以对应 PR 的 GitHub checks 为准；生产验收必须另有获准的目标环境证据。以下不是上架公告，所有新能力均待生产验收。

| 分支/PR | 范围 | 前置或外部条件 |
|---|---|---|
| A 商业权益 | Free/Plus 容量保障、可核验的成本统计 | 已有消费者/开发者原子账本；没有真实账单时不推出运营实付金额 |
| B 价格快照 | 地区报价、规格、货币、用户参考价与覆盖率 | 自有采购 Worker；只有有出处的数据可参与计价 |
| C 周预算优化 | 基于同一报价集比较周候选与基准；依据覆盖率限制预算结论 | B；不等同于商家实时售价 |
| D 基础洞察 | 7/30 天实际打卡、历史目标快照与明确分母 | 原始记录不设付费墙 |
| E 高级洞察 | 长期趋势、证据化对比、体重与选择性导出/解读 | D；无有效营养/计划/体重记录时不做推断 |
| F 自适应规划 | 依据观察提出可拒绝建议，接受后才影响新周预览 | D 和通过验收的七天优化；不是自动改档案 |
| G 高级采购 | 库存、包装、损耗、替换与有界的单/多店方案 | B/C；缺覆盖时不可声明整篮更便宜 |
| H 支付商业化 | 默认禁用；隔离的测试订单、通知与权益交付 | 商户准入、正式契约/凭据、SKU 审批、真实对账：外部条件；未满足时禁止收款 |
| I 发布验收 | 跨功能校验、旧库升级、浏览器视口、可复现性能与回滚 | 各功能分支最终版本；不修改生产 D1、Secrets、域名或 Sites 身份 |

[发布步骤和回滚](commercialization-release-checklist.md) · [洞察数据政策](diet-insights-data-policy.md) · [基础版本审计](commercialization-gap-audit.md)。核对部署时以每个 PR 的最终 SHA 和对应快照为准。合并功能前仍须人工审查，不能互相复制未合并代码。对实际收费或自动续费不做任何可用承诺。

## 本批证据（本地实测，不是生产验收）

| 项目 | 实现 / 验收状态 | 部署门槛 |
|---|---|---|
| C · [#30](https://github.com/zane-158dou/shike-meal-planner/pull/30) | 已实现；独立 CI 通过。历史采价 fixture 567 个状态、21 次有界预读、搜索中 0 次采购请求；缺价的硬预算拒绝。 | 依赖 B 已发布的报价 API；在目标地区重新核实覆盖。 |
| E · [#33](https://github.com/zane-158dou/shike-meal-planner/pull/33) | 已实现；独立 CI 通过。1–90 天、计划/实际证据、训练/休息、体重、脱敏导出、显式同意后的可选周报。 | Sites `0015_weight_records.sql`，不修改采购库。`INSIGHTS_AI_ENABLED` 默认关闭。真实模型、原生分享及打印尚未验证。 |
| F · [#29](https://github.com/zane-158dou/shike-meal-planner/pull/29) | 已实现；独立 CI 通过。7/30 天证据不足不给建议；拒绝不改，采纳仅改新预览软参数。 | 注销、改档、撤权须重新核验；不根据 90 天报告自动推断。 |
| G · [#31](https://github.com/zane-158dou/shike-meal-planner/pull/31) | 已实现；独立 CI 通过。最多 8 家候选店、36 个组合；库存只在本次模拟扣减。受审替换仅限有足够证据的生西兰花/胡萝卜清蒸配菜组合。 | 不是任意食材替换、真实库存或全域最低价；比较不使用未经核验的出行成本。 |
| H · [#32](https://github.com/zane-158dou/shike-meal-planner/pull/32) | 适配契约、隔离沙盒及其 CI 通过；真实收款为**外部权限阻塞，未实现正式适配器，未生产验收**。 | 店主选定产品路径、商户与应用授权、适用签名规范、定价和退款政策获批后，另行接入验收。 |
| I · 发布 | 本地集成通过，远端状态见本 PR 的 Checks；所有新能力仍**待生产验收**。 | #30/#31 与 #33 原为堆叠 PR；核对 [采购线 #34](https://github.com/zane-158dou/shike-meal-planner/pull/34) 和 [洞察线 #35](https://github.com/zane-158dou/shike-meal-planner/pull/35) 进入实际 main 后再定发布版本。 |

合成组合版本：C `e511b3a`、E `fb4c37b`、F `5938d7e`、G `daf5b81`、H `fe63c50`，含 B `4bb84e5`。Node 24.19.0 / Windows / Chrome，本地 `npm test` 235/235，采购 Worker 5/5，ETL 2/2，typecheck、lint、生产构建、静态价格名录和 Drizzle 检查通过。账户 17 项、Developer、weekly Fit、打卡、高级洞察、自适应流程、通用浏览器 19 项、马来西亚采购 7 项及离线分享 1 项均通过。最初一次 C 的 CI 中本地 Worker 报网络连接丢失，最终 CI 通过，未删除断言。

复现完整视口/成本路径：在上述功能均已整合的构建上运行 `python tests/run-commercial-matrix.py --with-weekly-cost --output <新的本地空目录>`。仅发布工具独立于功能先合入时，可去掉 `--with-weekly-cost`，该模式不测试周价格。

组合测量见 [JSON](evidence/commercial-release/local-matrix.json)：八种尺寸均无页面级横向溢出；从含旧会话、订阅、菜单和未知用量记录的 0013 库升级到 0015，原记录不变，外键问题 0。一个手动 CNY 样本有 34 个候选、174 个状态；从触发到预览可见 133.45 ms，响应 33,295 bytes，预读 0 次，覆盖率仅 10%，已知小计 CNY 10.00，**整篮费用未知**。本地 7/30 天各 10 次预热 HTTP 请求的中位数为 21.77 / 11.50 ms，最大响应 4,157 / 12,140 bytes。上述矩阵新增 AI 请求/付费地图记录/正式订单均为 0；没有生产 D1 计费读写量、CPU 或真实模型 Token 账单，不当作零成本。此本地样本不是最坏负载或生产 SLA。

[手机周预算](evidence/commercial-release/weekly-cost-390.png) · [桌面周预算](evidence/commercial-release/weekly-cost-1440.png) · [手机洞察](evidence/commercial-release/insights-390.png) · [桌面洞察](evidence/commercial-release/insights-1440.png)
