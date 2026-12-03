# Google 付费地图：配额与账务审计

同源 `POST /api/google-places` 通过 `protectedGoogleCall(request)` 检查身份、输入与预算，再向固定 Google 接口发出至多一次请求。没有公开成本管理接口。外部 Google Maps 搜索、导航和独立 Embed 不消耗这三类配额；数据库或认证故障时使用免费链接，不直接绕过代理。

## 上线与故障处理

1. 所有 Worker 必须共用同一个生产 D1 `DB` 并应用 `drizzle/0007_map_api_usage.sql`。不要按实例分库或回退到内存。先在隔离 D1 验证迁移，常规测试不使用真实 Key。
2. Worker secret 使用已有 `AUTH_RATE_SECRET`（至少 32 字符）及受限的 `GOOGLE_MAPS_SERVER_KEY`。请求必须是原始本站、同源 POST JSON；客户端不能指定 URL、Key、用户标识、Field Mask 或重试次数。路由只返回规范化的候选、门店及所需 attribution，按需下发签名游客 Cookie。切勿记录原始第三方响应、请求体或 Google 请求 URL。
3. 三个方法的日上限依次由 `GOOGLE_NEARBY_DAILY_LIMIT`、`GOOGLE_TEXT_SEARCH_DAILY_LIMIT`、`GOOGLE_GEOCODING_DAILY_LIMIT` 控制。默认 50、50、100；所有方法共用 `GOOGLE_MAPS_RATE_LIMIT_PER_MINUTE`，默认 10。非负整数，0 禁用，误配置不放行。不同部署必须同步配置；紧急停用可同时撤销服务端 Key。应用层只保护经过本边界的流量，不替代 Google Cloud 配额、Key 限制和预算告警。
4. 所有额度以 **D1 时钟** 为准：日/月为 UTC+8 自然日/月，分钟为固定自然分钟（Unix epoch / 60，不是滚动窗口）。相邻分钟可发生短时突发。已验证账号 20 次/日，签名游客会话 10 次/日，每个主体最多 2 个在途请求。游客额外共享可信 Cloudflare 入口地址维度的 30 次/日和 4 个在途名额；非 Workers 或没有可信值时共用保守桶，不接受转发头。清 cookie 不会重置网络维度。共享网络可能误限，请使用免费链接。
5. `INSERT … SELECT … WHERE` 是一条写语句，在 D1 主库同时检查所有占用维度并预留；只有成功且确认恰一行变更才继续。预留 10 秒后不可发送；跨分钟也必须重新申请。发送前再原子写入 `exposed`，之后至多一次 fetch，20 秒超时、禁跳转、无自动重试。重试是全新调用与预留，不能复用旧许可。失联的在途锁 60 秒后到期，**不会**从日/分钟账本退款。

| 持久状态 | 如何解释 |
| --- | --- |
| `pending/reserved` | 已预留，尚未获发出许可；有效期内占配额，费用 0。崩溃后自然过期。 |
| `unsent/released` | 确知未发出，释放配额，次数和费用均为 0。 |
| `ok` 或 `failed` / `exposed` | 单独一次上游尝试；成功和已知失败均保守计入敞口。 |
| `unknown/exposed` | 已承诺发出，结果未知，包括超时、结算失败以及 Worker 在发出前后崩溃；不得手动退款。 |

D1 和 Google 之间没有分布式事务。`request_count` 不是点击次数，也不是 Google 提供的收据：它计算单次发送尝试，**在极小的提交与发送间隙可能多计**。`completed_at IS NOT NULL` 表示本地观察到结局，并不代表 Google 已开账单。没有跨状态的无条件更新；故障调查不要删除当天记录或把 `exposed` 改成 `released`。

## 费用版本与对账

`global-list-2025-03-pro-v1` 是估算基准而非实时询价。采用 Google 2025-03 价格体系的全球美元首档列表价假设：Nearby Search Pro 与 Text Search Pro 各 USD 32 / 1,000；Geocoding USD 5 / 1,000。每次发送决策时固定 SKU、版本、币种和整数微美元（32,000 / 5,000），不扣免费量。Places 的 `displayName` 等展示字段不是 IDs Only；固定白名单中没有 Enterprise 字段，禁止 `*`。变更字段前必须复核 SKU，不能只更改 Field Mask。

上线前由运营人员重新核对 [全球价格表](https://developers.google.com/maps/billing-and-pricing/pricing)、[Nearby 字段与 SKU](https://developers.google.com/maps/documentation/places/web-service/nearby-search#fieldmask)、[Text 字段与 SKU](https://developers.google.com/maps/documentation/places/web-service/text-search#fieldmask) 和实际合同；如不同，请更新费率并使用**新版本**，保留历史行原值。这不是已核验的当前报价，不保证覆盖未来价格、地区差异、税费或汇兑。免费额度按 SKU、账单周期、实际计费账号和适用条件计算，其他项目也可能使用该额度。没有账号级依据时不展示净费用。以 Cloud Billing 导出及发票为实付依据；按 SKU 与供应商账单时区另行对账，不能将 UTC+8 月汇总直接视为账单金额。

## 运营 SQL（仅授权 D1 控制台/CLI）

不要通过匿名 API 发布全站成本或限流明细。以下结果只含汇总。延迟为 D1 发送标记到本地完成写入的毫秒数，包含网络、解析及写入耗时。

```sql
-- 每日：次数、成功率、已知失败率、未知率。没有发送尝试时比例为 NULL。
SELECT day, api_method, sum(request_count) AS attempts,
       round(100.0*sum(status='ok')/nullif(sum(request_count),0),2) AS success_pct,
       round(100.0*sum(status='failed')/nullif(sum(request_count),0),2) AS known_failure_pct,
       round(100.0*sum(status='unknown')/nullif(sum(request_count),0),2) AS unknown_pct
FROM map_api_usage GROUP BY day,api_method ORDER BY day DESC,api_method;

-- 每月方法用量与总敞口，按价格版本拆分（不可跨币种相加）
SELECT month,api_method,sku,pricing_version,currency,sum(request_count) AS attempts,
       sum(estimated_cost_micros)/1000000.0 AS gross_list_exposure
FROM map_api_usage GROUP BY month,api_method,sku,pricing_version,currency ORDER BY month DESC;

-- 最近秩 P50/P95，不对未知延迟补 0
WITH ordered AS (
 SELECT day,api_method,latency_ms,
   row_number() OVER(PARTITION BY day,api_method ORDER BY latency_ms) AS rn,
   count(*) OVER(PARTITION BY day,api_method) AS n
 FROM map_api_usage WHERE request_count=1 AND latency_ms IS NOT NULL
) SELECT day,api_method,max(n) AS samples,
 max(CASE WHEN rn=(n+1)/2 THEN latency_ms END) AS p50_ms,
 max(CASE WHEN rn=(95*n+99)/100 THEN latency_ms END) AS p95_ms
FROM ordered GROUP BY day,api_method;

-- 将 VALUES 替换为实际部署的四项限额。包括已暴露调用及尚可发出的预留。
WITH limits(method,cap) AS (VALUES ('nearby',50),('text',50),('geocoding',100),('ALL/minute',10)),
 occupied AS (SELECT api_method,minute FROM map_api_usage WHERE day=date('now','+8 hours')
  AND (billing_status='exposed' OR (billing_status='reserved' AND lease_until >
    1000*CAST(strftime('%s','now') AS INTEGER)+CAST(substr(strftime('%f','now'),4,3) AS INTEGER))))
SELECT method,cap,max(0,cap-(SELECT count(*) FROM occupied WHERE api_method=method OR
  (method='ALL/minute' AND minute=CAST(unixepoch('now')/60 AS INTEGER)))) AS remaining
FROM limits;
```

## 隐私与保留

账本不含密钥、地址、经纬度、查询词、IP、邮箱、原始账号 ID 或 Google 响应。主体/网络列为带服务端密钥、隔离用途的 HMAC，不是匿名公共数据。游客 cookie 最长 24 小时，`Secure`、`HttpOnly`、`SameSite=Strict`。轮换 `AUTH_RATE_SECRET` 会重置主体桶并使游客签名失效，但不影响全局账本；避免在额度周期内无故轮换。限制运维访问，在既定保留策略内仅保留必要数据。可于 UTC+8 日切至少两日后批量去除不再参与配额的标识（示例，可重复运行）：

```sql
UPDATE map_api_usage SET principal='expired',guest_network=NULL WHERE id IN
 (SELECT id FROM map_api_usage WHERE day < date('now','+8 hours','-2 days') AND principal <> 'expired' LIMIT 500);
```
