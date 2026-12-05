# 采购清单核价（PR B）

清单 → **Plus · 采购价格快照** → 确认国家、范围及有效天数。只对未勾选的清单项估价，不改动餐单、营养记录、预算或采购勾选。展开一项可核对商品、选择计价方式、提供本人核实的参考价；从「快照来源与版本」下载 JSON。基础清单、地图、门店与已有比价保持原权益。

后续 [高级采购比较（PR G）](advanced-procurement.md) 会在匹配前合并同名同维度清单需求；基础展示仍取第一条有效报价，完整快照现在保留最近至多 8 条通过验证的门店报价，并以当前账号参与内容摘要。以下单价证据来自 PR B 当时的采价，不代表当前价格。

## 价格的含义

- MY 以 MYR 表示官方采价或用户参考；CN 仅以 CNY 表示用户参考。没有换汇、抓取中国零售价或估算缺失金额的逻辑。
- 首次核价与每次调整都由同源 `POST /api/procurement/snapshot` 检查会话、预期账号、有效 Plus SQL。客户端传入的 tier 不构成授权；请求及响应不持久化到账户或共享缓存。切换账号或更改清单后旧面板失效。
- 引用现有官方词典与食材库的精确别名，拒绝用模糊匹配推导精确价。已复核生鲜散称映射见下表。即使编码相同，名称、单位或组别改变亦需重新确认。肉类部位、蛋品等级、包装、品种、品牌默认不做自动选择。用户只可确认**当前数据版本、当前食材候选集**中的编码；门店报价的商品名/规格必须再次吻合。公开查询最多取前 12 条候选，可能有未列出的匹配项；可改用参考价。
- `1kg` 对于已核验的散称生鲜是计价基准，不等于必须买一袋。对于其他商品，使用者确认包装/散称方式。包装按需求除以每包规格向上取整。质量、体积、个数与每类容器分别计量，不推断密度、每个重量、罐装净重或烹调损耗。不同清单行独立备料，不合并余料或包装。
- 默认把清单输入作为待买毛量。若输入其实是可食克数，在确认规格或参考价时填写有依据的可食率（1–100%）。例：450g 可食量、80% 可食率，需毛量 562.5g，500g 包装须买 2 包。无此依据不推测可食率；不是营养反算。复杂组合包装无可靠换算时保留原始规格，不进入小计。
- 官方报价按最近采价（同日按门店编号打破并列）取一条；不是最低价、实时库存或单店采购方案。有效期按 UTC+8 自然日含当日计算，拒绝未来日期。选门店时在 SQL 分页之前过滤门店编号。空结果、过期、上游异常、未确认、不可换算、超出查询预算都不计入覆盖；不会放宽时效或跨城借价。
- 结果是**已覆盖小计**，覆盖率分子为已算出采购成本的行数，分母为全部待买行数；官方行另计。零覆盖返回 `null`，并非总价零。

## 服务端集成契约

`lib/procurement-basket.ts` 是严格输入边界；`buildPriceSnapshot(basket, readPublic, now)` 独立于周优化器。实际传入已有的 `readOwnedProcurement`，复用服务端 `SHIKE_PROCUREMENT_API_ORIGIN` 与 5.5 秒 GET 超时。仅发送词典内查询词、官方商品编码、公开地区/门店、数据版本与查询边界，不发送账号、Cookie、完整清单、数量、手动价、食谱或饮食档案。中国和纯手动清单无需任何外部请求。

至多 32 KiB、96 行、3 个并发查询流程、21 次实际公共读取；10 秒后不再启动未缓存请求。进行中的请求在本次计算内合并，不跨 Worker 请求共享 Promise。仅原始公共页面可在 isolate 内复用（30 秒，128 条，以查询含版本和区域为键）；采购 Worker 既有速率与读保护继续生效。缺少绑定、D1 不可用、超时、数据换版时返回显式未覆盖，不切换到其他商家报价。

每个结果携带 `schemaVersion`、`mappingVersion`、`dataVersion`、UTC 时间、SHA-256 内容 ID、区域、来源、采价日期、明细、整分金额与覆盖。冻结的结果可直接传给后续 PR C 的内存搜索；**不要在优化循环中调用价格服务，也不要拿历史快照证明当前会员权益**。下载文件是用户本地记录，不是已签名的服务端凭证。原有周算法的相对成本/评分不在此 PR 里改写为货架金额。

未来中国供应商须实现 `ProcurementPriceProvider.resolve`，由服务端按 CN 路由，使用授权数据提供 CNY 整分、日期、可验证的商品/门店/地区/规格、来源及版本，并通过同样的版本、时效、成本与隐私边界测试；未接入前返回无官方价。没有新增 ETL、D1 表或 Site 迁移。若发布，请先更新独立采购 Worker（`prices`/`compare` 原端点新增可选正整数 `premise_code`），再更新 Site。旧 Worker 拒绝该新筛选，不可忽略它重试。

## 数据复核与本地证据

2026-12-05（UTC+8），只读检查 [官方商品 CSV](https://storage.data.gov.my/pricecatcher/lookup_item.csv)。以下记录均为 `1kg / BARANGAN SEGAR / SAYUR-SAYURAN`，而非测试生成的编码：

|编码|官方名|清单食材|
|---:|---|---|
|109|LOBAK MERAH|胡萝卜|
|113|TIMUN|黄瓜|
|114|TOMATO|番茄|
|1479|BROKOLI|西兰花|
|1559|KANGKUNG|空心菜|

[只读实测快照与请求](evidence/procurement-snapshot/public-record-check.json)：通过本地价格提供层对已发布的公共采购 Worker 读取 status / items / prices。Selangor / Sepang，2026-12-04，门店 8614 PASAR AWAM DENGKIL，商品 114 TOMATO，MYR 9.00 / 1kg，示例 250g 对应 MYR 2.25。该记录不是今日承诺价；试算数量是人为输入，并非实际购买记录。来源 [PriceCatcher, KPDN / DOSM](https://data.gov.my/data-catalogue/pricecatcher)，[CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)；SHIKE 做单位、金额与覆盖换算。

[手机 390px](evidence/procurement-snapshot/prices-manual-fixture-390.png) · [桌面 1280px](evidence/procurement-snapshot/prices-manual-fixture-1280.png)：本地构建 Site + 临时 D1 会员会话 + 浏览器真实生成的购物清单；CNY 6.50 / 500g 是**测试者输入的合成参考价**，不是中国商超采价。用 `npm run build` 后运行 `python tests/run-account-release.py --prices-only` 可复现（本机 Chromium 或设置 `SHIKE_BROWSER_CHANNEL=msedge`）。该套件也直接断言过期会员伪造 tier 被 403 拒绝。`npm test` 使用独立的合成报价 fixture；`node --experimental-strip-types --test procurement/api.test.mjs` 测试公共查询约束。没有生产账号操作、部署或付费 API 调用。
