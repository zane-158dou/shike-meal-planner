# 七天联合优化：Worker 配置与故障判读

这些是服务端字符串变量，不是凭据。只管本地营养优化，不改变会员资格、AI 池、Token 或商业计费。未设置时沿用下表默认值；布尔值只接受 `true` / `false`，限额为 1–1000000 的十进制整数，租约为 1–300000 毫秒。无效配置拒绝计算。若暂停整个功能，应同时关闭两个池；无池间回落。

| Worker 变量 | 默认 | 作用 |
|---|---:|---|
| `WEEKLY_PLUS_POOL_ENABLED` | true | 有效商业 Plus 或仅 Plus 测试授权 |
| `WEEKLY_DEVELOPER_POOL_ENABLED` | true | 活跃 Developer 专用，与 Developer AI 开关独立 |
| `WEEKLY_PLUS_HOURLY_LIMIT` | 12 | 每个 Plus 账号滚动 1 小时有效预览上限 |
| `WEEKLY_PLUS_DAILY_LIMIT` | 50 | 每个 Plus 账号滚动 24 小时有效预览上限 |
| `WEEKLY_PLUS_ACCOUNT_CONCURRENT` | 1 | 单个 Plus 账号的并发上限 |
| `WEEKLY_DEVELOPER_ACCOUNT_CONCURRENT` | 2 | 单个 Developer 账号的并发上限，不豁免 |
| `WEEKLY_PLUS_POOL_CONCURRENT` | 6 | Plus 池租约数 |
| `WEEKLY_DEVELOPER_POOL_CONCURRENT` | 2 | Developer 池租约数 |
| `WEEKLY_GLOBAL_CONCURRENT` | 8 | 两池合计租约数 |
| `WEEKLY_ACCOUNT_HARD_ATTEMPTS_24H` | 100 | 同一账号跨池的安全上限，不是产品配额 |
| `WEEKLY_PLUS_POOL_HARD_ATTEMPTS_24H` | 5000 | Plus 池尝试上限 |
| `WEEKLY_DEVELOPER_POOL_HARD_ATTEMPTS_24H` | 500 | Developer 池尝试上限 |
| `WEEKLY_GLOBAL_HARD_ATTEMPTS_24H` | 5500 | 两池总尝试上限 |
| `WEEKLY_LEASE_MS` | 30000 | 运行租约，需为计算、校验与 D1 结算留足时间 |

按 D1 时钟滚动计数；不在零点重置。Plus 产品限额以受理时刻归窗，运行中预留名额。只有通过完整周验证并生成摘要的预览才消耗产品次数；失败、取消和超时释放产品名额，不退硬尝试。撤销权限或迟到结算不产生回执。客户端取消不能撤销在断开前已完成的计算，但不应用其结果。

审计：用户中止为 `status=cancelled`（`WEEKLY_CANCELLED`），一般失败为 `failed`。计算超时为 `status=timeout, timeout_reason=compute_deadline`（`WEEKLY_TIMEOUT`）；租约到期由下次受理或结算清理，为 `status=timeout, timeout_reason=lease_expired`（迟到结算返回 `WEEKLY_LEASE_EXPIRED`）。部署 `0016` 前的超时原因保留 NULL，不推测。

`WEEKLY_` 错误码：`POOL_DISABLED` 为 503；`ACCOUNT_CONCURRENT`、`POOL_CONCURRENT`、`GLOBAL_CONCURRENT` 为并发压力，勿自动轮询；`HOUR`、`DAY` 为个人产品窗口，`ACCOUNT_ATTEMPTS`、`POOL_ATTEMPTS`、`GLOBAL_ATTEMPTS` 为硬尝试保护（均为 429）。窗口等待秒数按实际受理时间求得，非服务承诺。`DUPLICATE` 为 409，同账号同 UUID 只受理一次，即便上次失败；`TIMEOUT` 或 `UNAVAILABLE` 不提供伪造冷却时间。所有这些响应都不会自动修改原餐单。
