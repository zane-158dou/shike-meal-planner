# 马来西亚采购：发布与回滚

## 功能与边界

用户指定 MY 或采购地址解析为 MY 时启用本地适配器；地图模式独立。品牌、三语联想、食材采购渠道判断都在本地进行。浏览器按需请求同源 `GET /api/procurement/premises`。有有效活动版本时，Worker 优先读取 D1 的 `eligible=1` 门店；活动版本缺失或查询失败时，使用按州拆分的官方静态快照。静态门店放在 Worker 服务端分片，浏览器只收到当前查询的一页。默认每页 20 条，可按州、行政区、品牌、类别和名称/地址筛选。游标绑定数据源、版本和筛选条件。地区没有数据不等于附近没有店。

静态快照可通过 `npm run procurement:my:generate-static` 更新，`npm run procurement:my:validate-static` 验证。空库可以直接运行发布后的完整采购功能，D1 导入仍可按下文独立进行。发布前在临时空库启动生产 Worker 构建并查询实际门店，核对响应 `dataSource=static` 和版本号，并检查客户端 JavaScript 产物没有门店分片。发布后在生产用同一查询复核当前版本和导航链接。

PriceCatcher 和实时 Google 结果分开展示，不仅凭品牌名合并同店。前者不提供经纬度、距离或营业状态；后者只在用户主动搜索、有合适位置、运营方已配置且额度允许时使用，距离是直线距离。站外搜索、导航无需地图 Key。访客没有 Plus 门槛。不将采购清单、营养资料或账户数据交给地图商。

[数据来源与报告](pricecatcher-import.md) · [品牌证据与别名](malaysia-procurement-phase2.md) · [Google 配置](google-maps-integration.md) · [额度与用量](map-api-usage.md)。本地名录请求消耗 D1 读资源，不消耗 Places 配额或 LLM Token。收费搜索复用既有 D1 预留、匿名/账户及全站限制和超时；一次点击最多发起一次上游请求，失败后手动重试，避免自动重复计费。Key 仅配在 Worker；可选 Embed 使用独立的浏览器受限 Key。

## 可选的 D1 名录激活（一次只运行一个发布者）

1. **本地**：Node 24、`npm run install:ci`；运行 `npm run procurement:my:migrate`、`npm run procurement:my:import`、`npm run procurement:my:stats`，最后 `npm run build`。数据保存在本地 D1。这个配置使用本地占位 ID，**不可拿来操作远程库**。
2. **预览**：在控制台确认独立的预览 D1 ID、数据库备份/恢复点、Cloudflare 账号和目标环境。记录旧版 Worker 及旧 `procurement_active` 指针（首次迁移后应为空）。通过现有平台迁移流程应用本分支的兼容迁移 `0012_procurement_premises.sql`；核对 Drizzle journal，不要对已应用的 SQL 再跑一遍。若其他分支已占用此编号，在合并前基于最新 main 重新生成快照和迁移并复测。
3. 在管理员机器验证并留存官方 CSV、校验和和旧活动版本。用 `node --experimental-strip-types scripts/procurement-release.mjs --file <verified.csv> --expected <旧版本或none> --output <新的临时.sql>` 生成离线发布文件。它不联网、不改数据库；含公开门店数据，不入代码仓库。SQL 会校验旧指针、覆盖率、所有暂存字段及总数，最后才发布指针。默认不删除旧版本。
4. 经环境负责人授权后，使用**指向目标环境**的 Wrangler 配置（`DB` 为该环境实际绑定），先在预览执行 `wrangler d1 execute DB --remote --config <preview-config> --file <临时.sql>`，或由同一平台的 D1 导入工具执行。必须遇错停止，不跳过断言。执行 `SELECT a.dataset_version,d.imported_at,json_extract(d.report,'$.eligibleProcurementRows') AS eligible FROM procurement_active a JOIN procurement_datasets d ON d.version=a.dataset_version`，与发布报告对账。用访客搜 Selangor / Sepang 并检查门店、地址导航链接；测试无 Key 和空结果。
5. **生产**：发布 Worker 时可继续使用静态快照。需要激活 D1 时，在预览验收、备份、迁移冲突协调及明确发布授权后，确认生产绑定与预览不相同，按生产当前指针重新生成并审核发布文件，再完成导入和对账。实时 Places 可不开启；没有密钥时名录与外部地图仍可用。如启用，另行获准测试真实请求及账单。不要在 PR CI 提供真实 Key。
6. **回滚**：D1 激活有问题时，从已审核备份取得上一活动版本，确认其报告为成功且行数完整，再使用带 `WHERE source='pricecatcher' AND dataset_version=<故障版本>` 的条件更新恢复旧指针，确认恰好改变一行。首次激活可同样条件删除仅这一条活动指针，让新 Worker 回到静态快照。保留新旧数据分区和迁移记录备查；不要删除其他业务表。静态数据本身回滚则恢复之前验证过的快照指针和 Worker 版本。

## 真实数据验收与性能（非生产）

Windows / Node 24.19.0 / 本地 Wrangler D1，官方 CSV SHA-256 `28fdc9e7143aa55a41eacaeea391b7e985e718df3bc07ce52f0f77374c9f1c84`。离线发布文件在全新、已迁移的本地 D1 读回 3,931 条，2,995 条 eligible。启动使用该数据库的本地 Worker 后，运行 `node --experimental-strip-types tests/procurement-real-local.mjs <port>`。每页 20 条；先预热 10 次，再测 50 次含 JSON 的回环 HTTP 请求，P95 **21.232 ms**；100 次预热后品牌筛选/搜索联想 P95 分别 **0.018 / 0.244 ms**。这些不是冷启动或互联网 SLA。

| 地点 | 首页面数（+ 表示还有下一页） |
|---|---:|
| Kota Warisan / Bandar Sunsuria（Sepang 内文字匹配） | 1 / 0 |
| Cyberjaya / Petaling Jaya（Selangor 内文字匹配） | 1 / 20+ |
| Kuala Lumpur / Nilai | 20+ / 10 |
| Johor Bahru / George Town | 20+ / 1 |
| Kota Kinabalu / Kuching | 20+ / 20+ |

真实 Google Places、手机地图 App 接管导航、远程预览和生产 D1 不属于上述本地实测。Brand/PriceCatcher 记录不代表价格、库存、清真认证或实时营业。

## 最终回归与截图

合入 main `d97dd51` 后，采购迁移在每周优化迁移之后，编号为 `0012`。最终运行：`npm test` 179/179，`npm run typecheck`、`npm run lint`、`npm run build` 均通过。全新本地 D1 应用 `0000`–`0012` 并导入官方快照；`python tests/shike-e2e.py -v` 19/19；`python tests/malaysia-procurement-browser.py -v` 6/6（11 个视口组合，含全部六个要求尺寸）。两者均需将 `SHIKE_E2E_URL` 指向已就绪的本地 Worker；旧套件使用 `SHIKE_BROWSER_CHANNEL=chrome`。`python tests/run-account-release.py` 在一次性数据库验证了账户 15 项、饮食打卡和 weekly Fit。测试没有调用真实 Places。开发过程中共享构建产物曾造成测试资源 404，另一次并发运行时本地 Wrangler 退出；上述最终浏览器结果来自完整构建，采购专项在隔离 Worker 单独复测通过。

![手机采购筛选](malaysia-release/directory-390.png) ![手机真实门店卡片](malaysia-release/store-card-390.png)

![桌面采购名录](malaysia-release/directory-1440.png)
