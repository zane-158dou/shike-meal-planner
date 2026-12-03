# 国际采购地图：阶段 1–3 开发基线

基线为 `origin/main` 的 `037004610324187e616800c7e9f80e9e27d607f8`；开工时未列出开放 PR。main 的 [CI 47023844660](https://github.com/zane-158dou/shike-meal-planner/actions/runs/47023844660) 成功。这是基线结果，不是本分支的远端 CI。原数据库迁移为 `0000_ai_usage` 至 `0006_billing`，Sites 已将 D1 绑定为 `DB`。新增迁移应先在独立测试库验证，不覆盖线上数据。

本地验证记录：在未修改的 main 快照运行 `npm test`，110/110 通过。使用 Wrangler 本地 D1 绑定（独立测试数据库）顺序执行 `0000`–`0007`，新审计表初始为 0 行。用实际额度模块并发预留 18 次、不发起任何上游请求，仅模拟发送与结算标记：分钟上限为 10 时，10 次通过、8 次额度拒绝，审计计数为 10。这不是远端 D1 或真实 Google 验收。

随后在同一本地库执行 `0008_profile_map_mode.sql`：新增可空 `map_mode`，原有 10 条模拟计数保持不变。部署更新后的档案接口前须先应用此迁移。账户仅在用户主动保存时记录地图模式，不记录采购地址、GPS 或自动判断结果。最终本地检查：121 项 Node 测试、15 项 Chrome 浏览器回归、TypeScript、ESLint、生产 Worker 构建均通过；134 个客户端构建文件均未包含注入的测试密钥标记。

## 运营方配置

- 在 Worker 运行时设置 `GOOGLE_MAPS_SERVER_KEY`（仅 Places API (New) 和 Geocoding API）。不要用 `NEXT_PUBLIC_*`、不要把 Key 写进仓库、截图或客户端。服务端 Key 应按部署环境支持的可信出口配置应用限制，不要将浏览器域名限制当作服务端保护。
- `GOOGLE_MAPS_EMBED_KEY` 是单独的浏览器可见受限凭据，仅允许 Maps Embed API，按实际 HTTPS 站点设置网站白名单。不要复用 Server Key。部署前轮换曾被用于开发讨论的凭据。
- `/api/config` 保留现有布尔字段，新增 `googleMaps.serverConfigured` 与 `googleMaps.embedConfigured`。不返回任何 Key，也不联网探测。两 Key 相同时两个状态均为 false，付费调用入口也会拒绝发出请求；配置存在不代表授权、账单、数据库或额度正常。
- 本阶段不开放 Google 付费门店查询或嵌入 iframe。后续服务端接入必须经过额度预留；D1 或预留状态不确定时仅保留免费路径。用量及运维 SQL 见 [地图用量](map-api-usage.md)。

## 开发前核对的官方规范

| 文档 | 接入约束 |
|---|---|
| [Nearby Search](https://developers.google.com/maps/documentation/places/web-service/nearby-search)、[Text Search](https://developers.google.com/maps/documentation/places/web-service/text-search)、[公开价目表](https://developers.google.com/maps/billing-and-pricing/pricing) | 请求展示店名的 `places.displayName` 对应各自的 Pro SKU，而非 ID-only。按需显式列出字段，不用 `*`；不能把本项目配额等同于整个账单账号的免费额度。 |
| [Places 展示与存储政策](https://developers.google.com/maps/documentation/places/web-service/policies) | 不在高德地图绘制 Google 门店；保留必要的 Google 和第三方来源标识。不建设长期门店数据库；Place ID 的存储例外不适用于完整结果。 |
| [Geocoding](https://developers.google.com/maps/documentation/geocoding) | 地址解析在明确提交后执行，多个候选由用户确认；不为选择供应商而逐次反查。 |
| [Maps URLs](https://developers.google.com/maps/documentation/urls/get-started) | 跨平台搜索、导航链接使用 `api=1`，无需 Server Key。 |
| [Embed](https://developers.google.com/maps/documentation/embed/embedding-map)、[密钥安全](https://developers.google.com/maps/api-security-best-practices) | 后续 iframe 使用受限 Embed Key 和 `strict-origin-when-cross-origin`，不使用服务端凭据。 |

官方价格、字段等级和条款可能变化。付费接口启用前再次核对；真实 API、生产精度和线上账单需单独验收，不能由离线测试推断。
