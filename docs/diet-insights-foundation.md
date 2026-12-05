# SHIKE Insights · 饮食洞察（基础版）

在「饮食打卡」旁打开「饮食洞察」。选择 7 天或 30 天，更改截至日期即可查看过去区间；点选日历行可读数值、目标版本和记录状态。所有统计来自打卡时保存的核算，不重新匹配食品库、不向模型发送数据，不消耗 AI 额度。Free 的原始打卡、查询、修改、导出、删除不变。此版本不提供 90 天、计划执行率、体重、食物结构推断或下一周期建议。

## 日期与目标来源

- `GET /api/diet-insights?start=YYYY-MM-DD&end=YYYY-MM-DD&zone=Asia/Tokyo`。认证会话决定所有者，`X-Shike-Expected-Account` 仅校验当前账号。默认是所给 IANA 时区今天结束的 7 个民用日期（不传时区则 UTC）；只接受 1–30 天，不能含未来日期。存储的打卡日期不因换时区、DST 或 UTC+8 产品额度而改变。
- 复用 `nutrition_snapshots`：用户确认并保存健身档案，服务端验证输入、计算明确的七个日期及四项目标。只使用快照中对应日期，绝不延长有效期；既不读取当前档案推算过去，也不信任客户端提交的历史餐单、导入或模型报告。未正式保存、仅预览的计划不提供历史目标。
- 保存时使用服务端时间和客户端声明的 IANA 时区冻结确认民用日期。没有历史时区的旧记录，仅在目标日期不早于「确认时刻在 UTC+14 的日期」时使用：临界日宁缺不猜。同一天有多个合格版本时取 append-only `seq` 最大者。报告返回快照 ID、版本、公式、确认时刻及训练日标志；只表示计划训练状态。

## 分母和边界

| 数字 | 口径 |
| --- | --- |
| 打卡天数 | 至少一条实际食用或明确跳过记录的日期 / 区间民用日期。缺日保留空值，并非零。 |
| 餐次 | 每条独立加餐计一条；未记录正餐 = 早餐、午餐、晚餐中未标记的不同餐位数。加餐不补正餐。 |
| 已知营养覆盖 | 四项都有历史核算值的摄入观察数 / 所有摄入观察数；以食材计权。只有名称的餐计一次未知，明确全部未食用计一次已知零；跳过不增加观察数，零观察的区间无比例。 |
| 日均已知值 | 每个指标单独计算：已知日小计之和 / 至少有该指标已知值的天数。含部分记录的小计。只有明确跳过的日子有已知小计零，并不代表不存在其他摄入。 |
| 达成率 | 有历史目标、三正餐均已标记且所有已记录营养项核算完整的日期才可比较；范围内天数 / 可比较天数。无样本不显示 0%。热量、蛋白质容差 ±10%，碳水、脂肪 ±15%，复用现有 Fit 规则。差值 = 已知摄入 − 目标；相对差值 = 差值 / 目标。 |
| 工作日与周末 | 仅正餐已齐、营养完整日；周末为当地周六、周日。两组各至少两天时才并列日均和样本数。 |

每次分析用同一 D1 batch 检查服务端有效 Plus 与读取本人数据；真实已付订单、有效订阅或内部授权按既有产品规则判断。最大 500 条摄入记录、200 条候选快照；超限返回 422，不返回伪完整结果。数据与失败响应均 `no-store`。不持久化分析结果；切换账号会卸载报告、取消旧请求。账号导出已包含饮食记录及营养快照，注销仍由原有外键级联清除。

## Migration / rollback

1. 在独立本地 D1 用 `wrangler d1 migrations apply DB --local --config scripts/procurement-local.json --persist-to <disposable-dir>` 验证 0000–0014。0014 只添加 `(account_id,json_extract(input,'$.startDate'))` 索引，不写入历史目标、不修改原始数据。表达式的 SQL 使用 SQLite 语法（不要用工具把表达式引用为列名）。
2. 发布前按现有 D1 备份/恢复流程，在获授权的环境先迁移、再发应用。抽查 `EXPLAIN QUERY PLAN` 使用 `nutrition_dated_start`，`PRAGMA foreign_key_check` 无结果，并以合成账户验收。此 PR 未连接生产服务。
3. 回退应用即可；旧应用忽略新结果元数据，保留索引与全部原始记录。若必须移除索引，独立后续迁移 `DROP INDEX IF EXISTS nutrition_dated_start;`。不删除快照、不回写 profile、不回退其他模块迁移。

## 可复验的本地证据

`npm test`（包含 SQLite 授权/迁移测试）、`npm run typecheck`、`npm run lint`、`npm run build`，然后 `python tests/run-account-release.py --insights-only`。需要 Playwright 与 Chromium 或 `SHIKE_BROWSER_CHANNEL=msedge`。脚本只用 loopback Worker、可丢弃 D1 与合成账号，检验 320/375/390/430px 和桌面宽度、Plus/Free 切换、无记录、30 天、目标来源、网络故障重试，并输出截图。

[手机报告](evidence/diet-insights/insights-plus-390.png) · [桌面报告](evidence/diet-insights/insights-plus-1366.png) · [切换到 Free](evidence/diet-insights/insights-free-switch.png)
