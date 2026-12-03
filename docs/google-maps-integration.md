# 食刻国际采购地图：接口、密钥与数据流

采购页面 → 按采购地区与坐标选择 `MapProvider` → 高德仍用 `/api/places`，Google 只通过同源 `POST /api/google-places` 查询。用户的地图偏好、采购地点与门店来自不同数据：只同步主动保存的地图模式；不将位置或搜索结果写进计划备份。无法可靠判断边界时请用户确认，不用浏览器语言、IP 或默认深圳代替采购地。

| Google 操作 | 本站输入 | 结果与成本边界 |
|---|---|---|
| 类型搜索 | `method: nearby`、白名单 `type`、WGS84 中心、半径 | Places Nearby (New)，只请求一页；规范化、过滤并按直线距离排序，上限 20 家 |
| 品牌 / 本地语言 | `method: text`、原始 `query`、WGS84 中心、半径 | Places Text (New) 的位置偏置不保证在圈内；再按坐标和 Haversine 距离过滤，不以直线距离冒充路线里程 |
| 海外地址解析 | `method: geocoding`、`address` | 仅提交后调用 Geocoding，返回候选与可信国家信息，不在输入过程中付费 |
| 嵌入 / 导航 | 采购位置或同供应商 Place ID | 受限 Embed Key / 无 Key Maps URLs；外部导航没有站内半径承诺，不调用收费 Routes API |

地址解析返回 `locations`，门店搜索返回 `places`；服务端不公开整份第三方响应。未配置 Search Key、数据库故障或预算用尽时不绕过额度；有独立 Embed Key 时仍可主动展开地图，没有则只留外部搜索与导航，未指定位置也不影响采购清单。使用过程和限制见[发布清单](map-release-checklist.md)。

## 阶段 1–3 基线（历史验证，不是本次发布结果）

基线为 `origin/main` 的 `037004610324187e616800c7e9f80e9e27d607f8`；开工时未列出开放 PR。main 的 [CI 47023844660](https://github.com/zane-158dou/shike-meal-planner/actions/runs/47023844660) 成功。这是基线结果，不是本分支的远端 CI。原数据库迁移为 `0000_ai_usage` 至 `0006_billing`，Sites 已将 D1 绑定为 `DB`。新增迁移应先在独立测试库验证，不覆盖线上数据。

本地验证记录：在未修改的 main 快照运行 `npm test`，110/110 通过。使用 Wrangler 本地 D1 绑定（独立测试数据库）顺序执行 `0000`–`0007`，新审计表初始为 0 行。用实际额度模块并发预留 18 次、不发起任何上游请求，仅模拟发送与结算标记：分钟上限为 10 时，10 次通过、8 次额度拒绝，审计计数为 10。这不是远端 D1 或真实 Google 验收。

随后在同一本地库执行 `0008_profile_map_mode.sql`：新增可空 `map_mode`，原有 10 条模拟计数保持不变。部署更新后的档案接口前须先应用此迁移。账户仅在用户主动保存时记录地图模式，不记录采购地址、GPS 或自动判断结果。最终本地检查：121 项 Node 测试、15 项 Chrome 浏览器回归、TypeScript、ESLint、生产 Worker 构建均通过；134 个客户端构建文件均未包含注入的测试密钥标记。

## 运营方配置

- 在 Worker 运行时设置 `GOOGLE_MAPS_SERVER_KEY`（仅 Places API (New) 和 Geocoding API）。不要用 `NEXT_PUBLIC_*`、不要把 Key 写进仓库、截图或客户端。服务端 Key 应按部署环境支持的可信出口配置应用限制，不要将浏览器域名限制当作服务端保护。
- `GOOGLE_MAPS_EMBED_KEY` 是单独的浏览器可见受限凭据，仅允许 Maps Embed API，按实际 HTTPS 站点设置网站白名单。不要复用 Server Key。部署前轮换曾被用于开发讨论的凭据。
- `/api/config` 提供 `googleMaps.serverConfigured` 与 `googleMaps.embedConfigured`，仅当 Embed Key 独立且已配置时提供 `googleMaps.publicEmbedKey`。该字段是公开受限凭据；永不发送 Server Key，也不联网探测。两 Key 相同时两个状态均为 false。
- 必须启用 Billing、Places API (New)、Geocoding API（嵌入另启用 Maps Embed API）。站内每次真实上游尝试经过 D1 预留；D1 或预留不可确认则停止付费调用。环境变量、限额口径、审计 SQL 见[用量文档](map-api-usage.md)。

## 开发前核对的官方规范

| 文档 | 接入约束 |
|---|---|
| [Nearby Search](https://developers.google.com/maps/documentation/places/web-service/nearby-search)、[Text Search](https://developers.google.com/maps/documentation/places/web-service/text-search)、[公开价目表](https://developers.google.com/maps/billing-and-pricing/pricing) | 请求展示店名的 `places.displayName` 对应各自的 Pro SKU，而非 ID-only。按需显式列出字段，不用 `*`；不能把本项目配额等同于整个账单账号的免费额度。 |
| [Places 展示与存储政策](https://developers.google.com/maps/documentation/places/web-service/policies) | 不在高德地图绘制 Google 门店；保留必要的 Google 和第三方来源标识。不建设长期门店数据库；Place ID 的存储例外不适用于完整结果。 |
| [Geocoding](https://developers.google.com/maps/documentation/geocoding) | 地址解析在明确提交后执行，多个候选由用户确认；不为选择供应商而逐次反查。 |
| [Maps URLs](https://developers.google.com/maps/documentation/urls/get-started) | 跨平台搜索、导航链接使用 `api=1`，无需 Server Key。 |
| [Embed](https://developers.google.com/maps/documentation/embed/embedding-map)、[密钥安全](https://developers.google.com/maps/api-security-best-practices) | iframe 使用受限 Embed Key 和 `strict-origin-when-cross-origin`，不使用服务端凭据。 |

官方价格、字段等级和条款可能变化。付费接口启用前再次核对；真实 API、生产精度和线上账单需单独验收，不能由离线测试推断。

卡片标识 `public/google-maps-attribution.svg` 原样取自 Google [官方署名素材包](https://developers.google.com/static/maps/documentation/images/Google_Maps_Attribution_Assets.zip) 的 DarkGray 版本，仅作 Google Maps 来源标识，不是食刻品牌。源 SVG SHA-256：`62c52df68d8f450c860d5d65068fc96d63c2dfaec849b91ac64b3256a898936e`。保留第三方来源名称及合法链接。
