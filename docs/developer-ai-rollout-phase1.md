# Developer 托管 AI：生产启用检查（Phase 1）

## 当前根因和范围

main 已有 D1 服务端 capability 校验、Developer 独立池、独立成本预算及明确的 `AI_DEVELOPER_POOL_DISABLED`。默认开关为 false；授权 Developer 或 Plus 测试权益不会自动启用池。保留 fail-closed，不改个人商业额度，不回落消费者池。PR #26 正在调整同一 AI 核心链路，本 PR 避免覆盖其文件。

## 操作步骤（生产所有者执行）

1. 核对原 Sites 项目的部署版本、`DB` 绑定和 0013 或更新迁移，备份并确认 Developer grant 有效。不要使用本地占位数据库。
2. 核对实际启用模型的最新价格、最坏输入/输出费率、Token 预留及全站预算。由所有者批准金额后才启用真实托管服务。
3. 在目标服务端环境而非 NEXT_PUBLIC_、GitHub 或浏览器设置下列配置。若 Sites 不提供绑定/secret 管理入口，由具备目标部署权限的运营人员或托管方配置；单改 .env.example 不生效。
   - AI_DEVELOPER_POOL_ENABLED=true
   - AI_DEVELOPER_DAILY_REQUEST_LIMIT=50（建议起始）
   - AI_DEVELOPER_CONCURRENT_LIMIT=3（建议起始）
   - AI_DAILY_REQUEST_LIMIT=100（维持原消费者池）
   - AI_GLOBAL_HARD_DAILY_REQUEST_LIMIT=150（建议起始）
   - AI_DAILY_BUDGET_CNY_E8、AI_DEVELOPER_DAILY_BUDGET_CNY_E8、AI_MAX_CNY_E8_PER_TOKEN：根据核实费率及明确批准的预算填写正整数，不使用示例金额。
   - DEEPSEEK_API_KEY / DASHSCOPE_API_KEY：在服务端配置至少一个有效凭据，不记录明文。
4. 在目标运行环境对应的只读、脱敏环境配置中运行：
   `node --experimental-strip-types scripts/check-developer-ai-config.mjs`
   脚本不发起网络请求、不修改数据库、不回显密钥。退出 0 表示配置形态通过，不证明部署已生效、价格正确、D1 账本可用或供应商可用。若平台不支持导出绑定，在其管理入口核对同一清单，不将密钥复制进仓库。
5. 按现有 Sites 发布流程发布已审查 Worker；核对实际版本。登录已授权内测账号，在会员面板确认 Developer、Plus 权益、独立池启用、并发与日额度。获得付费调用授权后用最少一次托管 AI 请求验收，核对 D1 的 developer pool、quota_exempt 与实际 Token（供应商未报告时保留未知）。不清空旧账本；成本保护可能因旧的未知暴露而拒绝。
6. 用模拟供应商验证消费池耗尽但 Developer 可用、Developer 池上限、预算熔断、撤销/过期；不通过真实付费请求耗尽额度。

## 回滚

服务异常时将 AI_DEVELOPER_POOL_ENABLED 关闭，待在途预留安全结算。保留 D1 grant、订阅及账本；若需要撤销个别授权，使用既有审计流程。不触碰 weekly_compute_usage。

## 验收状态

本 PR 提供只读 preflight 和账户状态提示；CI 结果以 GitHub Actions 为准。尚未读取或修改生产密钥、绑定、数据库和实际付费模型，不得据此宣称线上问题已解决。
