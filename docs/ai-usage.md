# AI 用量账本与真实验收

本账本覆盖使用服务端托管 DeepSeek 密钥的调用；本地计算不消耗模型额度。不要用此表估算用户自带密钥或其他供应商的账单。先在目标 D1 应用 `drizzle/0001_ai_usage_audit.sql`；旧记录保留，不补造关联 ID、延迟、价格或用量。

## 路由集成约定

- 客户端每次生成一个随机 UUID 作为 `planId`；同一计划替换时复用。每次独立操作另生成 `requestId`；同次双击/重发复用相同 UUID。两者不是用户 ID，禁止放入姓名、备注等信息。
- 仅传必要候选和派生目标。对**最终消息数组**先调 `planTokenBudget(messages)`；若返回 null，在预留额度/发请求前返回 413，否则用 `budget.maxOutputTokens` 作为 `max_tokens`。输入按 UTF-8 字节及消息封装留量保守估算；它不是供应商实测 token。总预算 40,000、输入限 32,768、输出限 16,000，保留网络超时且不自动重试。
- 发出请求前 `entry = await reserveDeepSeekCall({requestId, planId, operation:'generate', model})`；真实 AI 替换传 `replace`，纯本地替换不写账本。不传参数与旧路由兼容，但无法跨次去重或关联替换。每个计划最多 4 次；每日托管调用限额按 UTC+8，原子预留；同 requestId 再次提交返回 409，不再次调用供应商。
- 先读 `usage = readTokenUsage(providerResult.usage)`，再解析菜谱；`finally` 中 `await recordDeepSeekCall(entry, providerResult, usage, outcome)`。成功标记 `ok`；失败传枚举错误码，不传异常消息。建议响应加 `{requestId:entry.id,planId:entry.planId}`（错误响应同理），保留原有字段。`id` 即本地 requestId；`provider_id` 和 `provider_model` 来自应答，`model` 是实际请求模型。`latency_ms` 包含预留至解析/校验结束的服务端耗时，不是推理时间。
- 未报告字段存 NULL，显式 0 才是 0。即使 JSON 解析或营养校验失败也保留已返回的用量。超时、无响应、挂起、非 2xx 没有可读取的 usage 时，费用未知，不能当作免费。挂起行应与供应商控制台对账。

## 价格与统计

未取得可审计的 `deepseek-flash` 生效价格、别名映射或适用时段证据。新行 `estimated_cost_cny_e8`、`pricing_version` 都为 NULL；旧的峰/谷区间仅为历史数据，不能当实际支出。引入价格之前，保存供应商[官方定价页](https://api-docs.deepseek.com/quick_start/pricing/)的可复核快照、生效时间（时区）、币种、适用模型、缓存命中/未命中与输出单价。仅对适用请求及完整可计价的实测 usage 乘以该版本费率。估算不等于发票。

对已迁移的 SQLite/D1 执行 `db/ai-usage-report.sql`：按请求（生成/替换）、生成日、成功计划、失败请求、挂起请求分别给出样本数、完整/未知数、已知小计及完整总计/均值。成功计划的生命周期开销含失败尝试与替换；生成日均值按当天所有生成请求计。部分未知时不输出貌似完整的均值/总和。单位是 10^-8 元；全未知小计为 NULL。没有样本的分组不出行。

## 验收与密钥边界

1. 用自己获授权、有额度的服务端凭据启动独立的本地 worker，迁移本地 D1；不得使用线上共享额度或转发到部署站点。显式授权本测试进程访问 `DEEPSEEK_API_KEY`（仅检查存在，不发送、不输出）；本地服务必须使用同一获授权密钥。可设置 `SHIKE_LOCAL_PORT`，默认 3000。
2. 在项目根目录运行 `node tests/ai-usage-live.mjs --live`。仅连接 127.0.0.1、拒绝重定向、最多三次规划请求且不重试，覆盖力量训练、多种忌口、经期照顾。记录每组实测 token、端到端时间、覆盖率、优化前后相对目标的有符号差值（kcal/g）及失败码；失败可能产生费用，请用 requestId 查 D1。退出码 2 表示被前置条件阻止，1 表示有失败，0 表示三组均收到 AI 与核算证据。阶段 2 起，运行前需先登录自己的本地测试 Worker，临时通过 `SHIKE_LOCAL_SESSION` 提供该本地账号的 Cookie 值（不含名称）；不使用生产会话，不粘贴到命令历史或报告，完成后退出并清理环境变量。请另外核对每餐是否满足约束，不把 HTTP 200 或本地结果当真实模型验收。
3. 离线模拟回归：`node --experimental-strip-types --test tests/ai-usage.test.ts`。样例测试中的成本是合成账本行，并非可用于生产的费率或真实调用。

本次环境检查：当前进程、Windows 用户/系统环境无该凭据，仓库根只有无密钥的 `.env.example`；未调用线上站点或供应商。对当前跟踪文件和 `git rev-list --all` 的 22 个本地可达提交做了不显示值的模式扫描（供应商/常见 token、私钥头、密钥赋值、敏感文件名）；没有发现疑似真实密钥。结论不涵盖未获取的引用、CI 日志、部署端设置、编码/分段秘密等。发现真实密钥应先撤销轮换，再处理历史。
