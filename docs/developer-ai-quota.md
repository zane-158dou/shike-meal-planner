# 托管 AI 额度与成本保护

开发者授权不是 Plus 订阅，也不是供应商免费账户。两家托管模型共用同一套 D1 账本；调用前必须有会话，并在**同一条条件 INSERT** 中读取数据库时钟、有效授权、商业套餐、用量与预算。用户自报角色、池、会员及模型不能改变托管计费路径。独立的个人密钥由持有人承担供应商费用；提交托管密钥仍按托管请求处理。

与基线 `d39b5be` 一样，未配置开关时开发者池关闭。启用后的默认账号并发由 5 调为 3。无需新迁移或第二份 AI 账本：`lib/authorization.ts` 核对账号的授权窗口和撤销状态，`lib/ai-usage-store.ts` 原子选择池并预留成本，`app/api/plan/route.ts` 只调用选定供应商一次并结算。预留被拒绝时不改用另一池、模型或个人密钥。

## 服务端配置

先应用数据库迁移，再在测试环境设置 Worker bindings。不要使用 `NEXT_PUBLIC_` 或把密钥交给浏览器。省略可选值；空串、负数、小数、越界整数和无有效费率的金额预算均会使托管请求在调用供应商前失败。

| Binding | 默认 | 含义 |
|---|---:|---|
| `AI_DEVELOPER_POOL_ENABLED` | `false` | 仅显式 `true` 且有服务端有效授权才可调用。未配置或 `false` 返回 `AI_DEVELOPER_POOL_DISABLED`，不占用消费者额度；非法值返回 `AI_USAGE_UNAVAILABLE` |
| `AI_DAILY_REQUEST_LIMIT` | 100 | 消费者池每日总尝试数 |
| `AI_DEVELOPER_DAILY_REQUEST_LIMIT` | 50 | 所有开发者合计每日总尝试数 |
| `AI_DEVELOPER_CONCURRENT_LIMIT` | 3 | 每个开发者的有效在途请求数 |
| `AI_GLOBAL_HARD_DAILY_REQUEST_LIMIT` | 150 | 两池合计的独立硬上限；调高单池上限不会自动调高全站上限 |
| `AI_DAILY_BUDGET_CNY_E8` | 未设置 | 全站两池共用的每日保守成本上限，单位 10⁻⁸ 元 |
| `AI_DEVELOPER_DAILY_BUDGET_CNY_E8` | 未设置 | 仅开发者池附加的每日成本上限；与全站预算取交集 |
| `AI_MAX_CNY_E8_PER_TOKEN` | 未设置 | 两家已启用模型、各输入/输出费率中的保守上界；启用任何金额上限时必填正整数 |

数值上限为 0 表示拒绝对应调用。按北京时间自然日/月；并发按账号计，不按模型或计划计。紧急停止新开发者请求：关闭 `AI_DEVELOPER_POOL_ENABLED`，保留账本和在途请求结算。停止所有托管请求可设全站请求上限为 0。切勿回删用量以解除预算限制。

## 如何理解用量

- Free / Plus 保持每日 3/20、每月 10/100、并发 1/3、每计划 4 次。开发者仅免个人每日、每月与每计划次数，仍受输入/输出 Token、超时、账号并发、独立池及全站上限限制。
- 以同一 request UUID 重试不会再次调用供应商或重复结算。失败释放个人产品次数，但池与全站的每日尝试数不退回。撤销后按消费者规则处理新请求，历史开发者记录不追溯扣次。
- 只将供应商报告的 Token 记为实际用量，包括返回用量的失败调用。`reserved_tokens` 不是实际 Token；`reserved_cost_e8` 是风险上界，不是发票。无法核实定价时，`estimated_cost_cny_e8` 保持 NULL，不报为零；汇总须同时列出未知样本数。
- 模型超时为 60 秒，预留租约为 120 秒。过期租约不阻塞并发或个人产品配额；迟到的成功响应不能交付或扣次。未结算、失败或未知用量保留成本上界；启用金额熔断时，如当日已有未知上界则不放行。预算变更前应核实两家模型最坏费率，不应以平均费率代替。
- 诊断区分个人日/月/并发/计划、池关闭或耗尽、全站硬上限、成本预算。失败后只允许重新诊断，不能绕开原子写入放行。供应商限频/余额/认证/超时独立于平台额度；不把未知错误归因为余额不足，也不回传供应商原始正文。
- 个人中心仅向当前有效 Developer 显示本人最近一次已预留但失败的调用（按开始时间排序）。仅显示固定错误类别及已知供应商名称，不显示原始错误、提示词、响应正文、请求标识或其他账号信息。预留前的拒绝不写用量；当次请求直接显示对应原因。

离线验证：`node --experimental-strip-types --test tests/ai-usage.test.ts tests/api-routes.test.ts`。使用临时 SQLite 和模拟供应商，不需要付费密钥。

## Production approval and rollout

The initial operating proposal is 50 shared daily Developer attempts and three concurrent requests per Developer. Keep the consumer pool’s existing allotment. The owner records the final caps, the enabled providers and the approved daily cost for the Developer pool and entire site before enabling either new production configuration or a Developer grant.

The pinned hosted DeepSeek model is the Flash endpoint and the reservation bounds each call to 40,000 tokens. For pricing expressed in CNY per million tokens, multiply the highest applicable input or output price by 100 and round up to obtain `AI_MAX_CNY_E8_PER_TOKEN`. Use the peak rate, and include the highest applicable rate of any other enabled hosted provider. A daily ¥1 budget corresponds to `100000000` units. Official rates are a reference for the operator, and the account invoice and approved budget govern production. [DeepSeek pricing](https://api-docs.deepseek.com/zh-cn/quick_start/pricing/) · [Alibaba Model Studio pricing](https://help.aliyun.com/zh/model-studio/model-pricing)

Check same-day ledger rows for missing cost exposure before turning on a daily monetary ceiling. Existing rows with unknown exposure make the guard fail closed for the applicable pool. Schedule the approved cutover after the Beijing date resets or wait for the applicable exposure to be resolved through the existing ledger process. Preserve all existing rows.

Leave the flag unset or `false` during staging. Set it to `true` only after schema, Worker and spending controls have been verified in the approved change window. To end an individual’s trial, revoke the capability and confirm that any paid entitlement remains active. For a pool incident, disable new Developer calls and allow existing reservations to settle. Neither procedure deletes ledger or subscription records.
